import { DurableObject } from "cloudflare:workers";
import { acquire, connect, sessions, type BrowserWorker } from "@cloudflare/playwright";
import { isHttpUrl, MAX_ACTIVE_SESSIONS, parsePageIndex, requireNonEmptyString } from "./validation.js";
import type { McpEnvironment } from "./environment.js";

type ActiveBrowserSession = {
  sessionId: string;
  startTime?: number;
};

type CloseableBrowserBinding = {
  closeSession(sessionId: string): Promise<{ status: "closing" | "closed" }>;
  getSession(sessionId: string): Promise<unknown | null>;
};

const MAX_BODY_BYTES = 64 * 1024;
const MAX_TEXT_CHARS = 20_000;
const KEEP_ALIVE_MS = 10 * 60 * 1000;
export const MAX_TABS = 10;
const MAX_SCREENSHOT_BYTES = 5_000_000;
const TAB_MARKER = "creator-workspace.browser-tab-id";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function badRequest(message: string, code = "invalid_request"): Response {
  return json({ error: { code, message } }, 400);
}

export class BrowserSessionDO extends DurableObject<McpEnvironment> {
  private queue: Promise<void> = Promise.resolve();

  private binding(): BrowserWorker {
    return this.env.BROWSER as unknown as BrowserWorker;
  }

  private async exclusive<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/internal/")) {
      return json({ error: { code: "not_found", message: "Not found." } }, 404);
    }

    return this.exclusive(async () => {
      try {
        if (url.pathname === "/internal/create" && request.method === "POST") {
          return json(await this.createSession());
        }
        if (url.pathname === "/internal/status" && request.method === "GET") {
          return json(await this.status());
        }
        if (url.pathname === "/internal/close" && request.method === "POST") {
          return json(await this.closeSession());
        }
        if (url.pathname === "/internal/reset" && request.method === "POST") {
          return json(await this.resetSession());
        }
        if (url.pathname === "/internal/operation" && request.method === "POST") {
          const length = Number(request.headers.get("content-length") ?? 0);
          if (length > MAX_BODY_BYTES) return badRequest("Request body is too large.", "body_too_large");
          const raw = await request.text();
          if (raw.length > MAX_BODY_BYTES) return badRequest("Request body is too large.", "body_too_large");
          let payload: { operation?: string; input?: Record<string, unknown> };
          try { payload = JSON.parse(raw); } catch { return badRequest("Request body must be valid JSON."); }
          if (!payload || typeof payload.operation !== "string" || !payload.input || typeof payload.input !== "object" || Array.isArray(payload.input)) {
            return badRequest("An operation and JSON object input are required.");
          }
          return json(await this.operate(payload.operation, payload.input));
        }
        return json({ error: { code: "not_found", message: "Not found." } }, 404);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Browser operation failed.";
        const status = /No active browser session/.test(message) ? 409
          : /expired|does not exist|not found/i.test(message) ? 410
          : /timed out/i.test(message) ? 504 : 502;
        return json({ error: { code: status === 409 ? "session_missing" : status === 410 ? "session_expired" : "browser_error", message } }, status);
      }
    });
  }

  private async activeSession(): Promise<ActiveBrowserSession | undefined> {
    const sessionId = await this.ctx.storage.get<string>("browserSessionId");
    if (!sessionId) return undefined;
    const active = await sessions(this.binding());
    const found = active.find((item) => item.sessionId === sessionId);
    if (!found) {
      await this.ctx.storage.delete("browserSessionId");
      await this.ctx.storage.delete("selectedPageIndex");
      await this.ctx.storage.delete("tabOrder");
      return undefined;
    }
    return found;
  }

  private async createSession() {
    const existing = await this.activeSession();
    if (existing) return { created: false, status: "active", startTime: existing.startTime ?? null };

    const session = await acquire(this.binding(), { keep_alive: KEEP_ALIVE_MS });
    await this.ctx.storage.put("browserSessionId", session.sessionId);
    await this.ctx.storage.put("selectedPageIndex", 0);
    return { created: true, status: "active", startTime: Date.now() };
  }

  private async status() {
    const hadSession = Boolean(await this.ctx.storage.get<string>("browserSessionId"));
    if (!hadSession) return { status: "absent" };
    const active = await this.activeSession();
    if (!active) return { status: "expired" };
    return { status: "active", startTime: active.startTime ?? null };
  }

  private async closeSession() {
    const active = await this.activeSession();
    if (active) {
      const browser = this.env.BROWSER as unknown as CloseableBrowserBinding;
      const result = await browser.closeSession(active.sessionId);
      if (result.status === "closing") {
        let released = false;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          if (!(await browser.getSession(active.sessionId))) {
            released = true;
            break;
          }
          await new Promise<void>((resolve) => setTimeout(resolve, 250));
        }
        if (!released) {
          throw new Error("Browser Run session is still closing; retry cleanup before creating a replacement session.");
        }
      }
    }
    await this.ctx.storage.deleteAll();
    return { status: "closed" };
  }

  private async resetSession() {
    await this.closeSession();
    return this.createSession();
  }

  private async withContext<T>(work: (context: any) => Promise<T>): Promise<T> {
    const active = await this.activeSession();
    if (!active) throw new Error("No active browser session. Create a session first.");
    const connectPersistent = connect as unknown as (endpoint: BrowserWorker, options: { sessionId: string; persistent: boolean }) => ReturnType<typeof connect>;
    const browser = await connectPersistent(this.binding(), { sessionId: active.sessionId, persistent: true });
    try {
      const contexts = browser.contexts();
      const context = contexts[0] ?? (await browser.newPage()).context();
      return await work(context);
    } finally {
      // connect() attaches to an existing Browser Run session. Closing this
      // Playwright connection disconnects the client without closing that session.
      await browser.close();
    }
  }

  private async identifyPage(page: any): Promise<string> {
    let existing: unknown;
    try {
      existing = await page.evaluate(`window[Symbol.for(${JSON.stringify(TAB_MARKER)})]`);
    } catch {
      // A page can be between documents while Browser Run reconnects.
    }
    if (typeof existing === "string" && existing.length > 0) return existing;

    const id = crypto.randomUUID();
    const script = `window[Symbol.for(${JSON.stringify(TAB_MARKER)})] = ${JSON.stringify(id)};`;
    await page.addInitScript(script);
    await page.evaluate(script);
    return id;
  }

  private async orderedPages(context: any): Promise<any[]> {
    const entries = await Promise.all(
      context.pages().map(async (page: any) => ({ page, id: await this.identifyPage(page) })),
    );
    const present = new Set(entries.map((entry: { id: string }) => entry.id));
    const stored = (await this.ctx.storage.get<string[]>("tabOrder")) ?? [];
    const order = stored.filter((id, index) => present.has(id) && stored.indexOf(id) === index);
    for (const entry of entries) {
      if (!order.includes(entry.id)) order.push(entry.id);
    }
    await this.ctx.storage.put("tabOrder", order);
    const pagesById = new Map(entries.map((entry: { id: string; page: any }) => [entry.id, entry.page]));
    return order.map((id) => pagesById.get(id)).filter((page): page is any => page !== undefined);
  }

  private async withPage<T>(
    input: Record<string, unknown>,
    work: (page: any, context: any) => Promise<T>,
  ): Promise<T> {
    return this.withContext(async (context) => {
      let pages = await this.orderedPages(context);
      if (pages.length === 0) {
        await context.newPage();
        pages = await this.orderedPages(context);
      }
      const storedIndex = await this.ctx.storage.get<number>("selectedPageIndex");
      const requestedIndex = parsePageIndex(input.pageIndex, storedIndex ?? 0);
      const pageIndex = Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < pages.length
        ? requestedIndex
        : 0;
      await this.ctx.storage.put("selectedPageIndex", pageIndex);
      return work(pages[pageIndex], context);
    });
  }

  private async operate(operation: string, input: Record<string, unknown>): Promise<unknown> {
    switch (operation) {
      case "tabs.list":
        return this.withContext(async (context) => ({
          tabs: await Promise.all((await this.orderedPages(context)).map(async (page: any, index: number) => ({
            pageIndex: index,
            title: await page.title(),
            url: page.url(),
          }))),
        }));
      case "tabs.open":
        return this.withContext(async (context) => {
          const url = input.url === undefined ? "about:blank" : input.url;
          if (url !== "about:blank" && !isHttpUrl(url)) throw new Error("Tab URL must use HTTP or HTTPS.");
          if (context.pages().length >= MAX_TABS) throw new Error("The session tab limit has been reached.");
          const page = await context.newPage();
          await this.identifyPage(page);
          if (url !== "about:blank") await page.goto(String(url), { waitUntil: "domcontentloaded", timeout: 20_000 });
          const pages = await this.orderedPages(context);
          const pageIndex = pages.indexOf(page);
          if (pageIndex < 0) throw new Error("The new tab could not be indexed.");
          await this.ctx.storage.put("selectedPageIndex", pageIndex);
          return { pageIndex, url: page.url() };
        });
      case "tabs.select": {
        const pageIndex = parsePageIndex(input.pageIndex);
        return this.withContext(async (context) => {
          if (pageIndex >= (await this.orderedPages(context)).length) throw new Error("Tab was not found.");
          await this.ctx.storage.put("selectedPageIndex", pageIndex);
          return { selected: pageIndex };
        });
      }
      case "tabs.close": {
        const pageIndex = Number(input.pageIndex);
        if (!Number.isInteger(pageIndex) || pageIndex < 0) throw new Error("pageIndex must be a non-negative integer.");
        return this.withContext(async (context) => {
          const pages = await this.orderedPages(context);
          if (pageIndex >= pages.length) throw new Error("Tab was not found.");
          const tabId = await this.identifyPage(pages[pageIndex]);
          await pages[pageIndex].close();
          const order = ((await this.ctx.storage.get<string[]>("tabOrder")) ?? []).filter((id) => id !== tabId);
          await this.ctx.storage.put("tabOrder", order);
          const nextIndex = Math.max(0, Math.min(pageIndex, order.length - 1));
          await this.ctx.storage.put("selectedPageIndex", nextIndex);
          return { closed: pageIndex };
        });
      }
      case "page.navigate": {
        const url = input.url;
        if (!isHttpUrl(url)) throw new Error("A valid HTTP or HTTPS URL is required (maximum 2048 characters).");
        return this.withPage(input, async (page) => {
          const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
          return { navigated: true, url: page.url(), status: response?.status() ?? null };
        });
      }
      case "page.back":
        return this.withPage(input, async (page) => ({ navigated: Boolean(await page.goBack({ waitUntil: "commit", timeout: 20_000 })) }));
      case "page.reload":
        return this.withPage(input, async (page) => {
          await page.reload({ waitUntil: "domcontentloaded", timeout: 20_000 });
          return { reloaded: true, url: page.url() };
        });
      case "page.snapshot":
        return this.withPage(input, async (page) => ({
          title: await page.title(),
          url: page.url(),
          text: (await page.locator("body").innerText({ timeout: 5000 })).slice(0, MAX_TEXT_CHARS),
        }));
      case "page.screenshot":
        return this.withPage(input, async (page) => {
          const image = Buffer.from(await page.screenshot({ type: "png", fullPage: false }));
          if (image.byteLength > MAX_SCREENSHOT_BYTES) throw new Error("Screenshot exceeds the 5 MB response limit.");
          return { mimeType: "image/png", data: image.toString("base64") };
        });
      case "page.click": {
        const selector = requireNonEmptyString(input.selector, "selector", 1000);
        return this.withPage(input, async (page) => {
          await page.locator(selector).first().click({ timeout: 10_000 });
          return { clicked: selector };
        });
      }
      case "page.type": {
        const selector = requireNonEmptyString(input.selector, "selector", 1000);
        const text = typeof input.text === "string" && input.text.length <= 10_000 ? input.text : (() => { throw new Error("text must be a string of at most 10000 characters."); })();
        return this.withPage(input, async (page) => {
          await page.locator(selector).first().fill(text, { timeout: 10_000 });
          return { typed: true, selector };
        });
      }
      case "page.press": {
        const key = requireNonEmptyString(input.key, "key", 32);
        return this.withPage(input, async (page) => {
          await page.keyboard.press(key);
          return { pressed: key };
        });
      }
      case "page.selectOption": {
        const selector = requireNonEmptyString(input.selector, "selector", 1000);
        const value = typeof input.value === "string" && input.value.length <= 1000 ? input.value : (() => { throw new Error("value must be a string of at most 1000 characters."); })();
        return this.withPage(input, async (page) => ({
          selected: await page.locator(selector).first().selectOption(value, { timeout: 10_000 }),
        }));
      }
      case "page.waitFor": {
        const selector = typeof input.selector === "string" ? input.selector : undefined;
        const text = typeof input.text === "string" ? input.text : undefined;
        if (!selector && !text) throw new Error("Provide selector or text.");
        const rawTimeout = Number(input.timeoutMs ?? 5000);
        const timeoutMs = Number.isFinite(rawTimeout) ? Math.min(10_000, Math.max(100, rawTimeout)) : 5000;
        return this.withPage(input, async (page) => {
          try {
            if (selector) await page.locator(selector).first().waitFor({ state: "visible", timeout: timeoutMs });
            else await page.getByText(text!, { exact: false }).first().waitFor({ state: "visible", timeout: timeoutMs });
            return { matched: true };
          } catch {
            return { matched: false };
          }
        });
      }
      default:
        throw new Error("Unsupported browser operation.");
    }
  }
}


export class BrowserSessionDirectoryDO extends DurableObject<McpEnvironment> {
  private queue: Promise<void> = Promise.resolve();

  private binding(): BrowserWorker {
    return this.env.BROWSER as unknown as BrowserWorker;
  }

  private async exclusive<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname !== "/internal/create" || request.method !== "POST") {
      return json({ error: { code: "not_found", message: "Not found." } }, 404);
    }
    return this.exclusive(async () => {
      const active = await sessions(this.binding());
      if (active.length >= MAX_ACTIVE_SESSIONS) {
        return json({
          error: {
            code: "session_capacity_reached",
            message: "The browser service has reached its configured limit of " + MAX_ACTIVE_SESSIONS + " active sessions.",
          },
        }, 429);
      }
      const sessionId = crypto.randomUUID();
      const stub = this.env.BROWSER_SESSION_DO.getByName(sessionId);
      const response = await stub.fetch(new Request("https://browser-session.internal/internal/create", { method: "POST" }));
      const result = await response.json() as Record<string, unknown>;
      if (!response.ok) return json(result, response.status);
      return json({ sessionId, ...result }, 201);
    });
  }
}
