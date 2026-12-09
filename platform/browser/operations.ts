import { isHttpUrl, MAX_TABS, parsePageIndex, requireNonEmptyString } from "./validation.js";
import type { BrowserOperationResult, BrowserSessionState } from "./contracts.js";

const MAX_TEXT_CHARS = 20_000;
const MAX_SCREENSHOT_BYTES = 5_000_000;
const TAB_MARKER = "creator-workspace.browser-tab-id";

type BrowserContextLike = {
  pages(): any[];
  newPage(): Promise<any>;
};

function copyState(state: BrowserSessionState): BrowserSessionState {
  return {
    selectedPageIndex: state.selectedPageIndex ?? 0,
    tabOrder: [...(state.tabOrder ?? [])],
  };
}

async function identifyPage(page: any): Promise<string> {
  let existing: unknown;
  try {
    existing = await page.evaluate(`window[Symbol.for(${JSON.stringify(TAB_MARKER)})]`);
  } catch {
    // A page may be between documents during navigation or provider reconnect.
  }
  if (typeof existing === "string" && existing.length > 0) return existing;

  const id = crypto.randomUUID();
  const script = `window[Symbol.for(${JSON.stringify(TAB_MARKER)})] = ${JSON.stringify(id)};`;
  await page.addInitScript(script);
  await page.evaluate(script);
  return id;
}

async function orderedPages(context: BrowserContextLike, state: BrowserSessionState): Promise<any[]> {
  const entries = await Promise.all(
    context.pages().map(async (page) => ({ page, id: await identifyPage(page) })),
  );
  const present = new Set(entries.map((entry) => entry.id));
  const order = state.tabOrder.filter(
    (id, index) => present.has(id) && state.tabOrder.indexOf(id) === index,
  );

  for (const entry of entries) {
    if (!order.includes(entry.id)) order.push(entry.id);
  }

  state.tabOrder = order;
  const pagesById = new Map(entries.map((entry) => [entry.id, entry.page]));
  return order.map((id) => pagesById.get(id)).filter((page): page is any => page !== undefined);
}

async function withPage(
  context: BrowserContextLike,
  input: Record<string, unknown>,
  state: BrowserSessionState,
  work: (page: any) => Promise<unknown>,
): Promise<unknown> {
  let pages = await orderedPages(context, state);
  if (pages.length === 0) {
    await context.newPage();
    pages = await orderedPages(context, state);
  }

  const requestedIndex = parsePageIndex(input.pageIndex, state.selectedPageIndex);
  if (input.pageIndex !== undefined && requestedIndex >= pages.length) {
    throw new Error("Tab was not found.");
  }
  const pageIndex = requestedIndex < pages.length ? requestedIndex : 0;
  state.selectedPageIndex = pageIndex;
  return work(pages[pageIndex]);
}

export async function executeBrowserOperation(
  context: BrowserContextLike,
  operation: string,
  input: Record<string, unknown>,
  previousState: BrowserSessionState,
): Promise<BrowserOperationResult> {
  const state = copyState(previousState);
  let result: unknown;

  switch (operation) {
    case "tabs.list": {
      const pages = await orderedPages(context, state);
      result = {
        tabs: await Promise.all(pages.map(async (page, pageIndex) => ({
          pageIndex,
          title: await page.title(),
          url: page.url(),
        }))),
      };
      break;
    }

    case "tabs.open": {
      const url = input.url === undefined ? "about:blank" : input.url;
      if (url !== "about:blank" && !isHttpUrl(url)) {
        throw new Error("Tab URL must use HTTP or HTTPS.");
      }
      if (context.pages().length >= MAX_TABS) throw new Error("The session tab limit has been reached.");

      const page = await context.newPage();
      await identifyPage(page);
      if (url !== "about:blank") {
        await page.goto(String(url), { waitUntil: "domcontentloaded", timeout: 20_000 });
      }
      const pages = await orderedPages(context, state);
      const pageIndex = pages.indexOf(page);
      if (pageIndex < 0) throw new Error("The new tab could not be indexed.");

      state.selectedPageIndex = pageIndex;
      result = { pageIndex, url: page.url() };
      break;
    }

    case "tabs.select": {
      const pageIndex = parsePageIndex(input.pageIndex);
      if (pageIndex >= (await orderedPages(context, state)).length) {
        throw new Error("Tab was not found.");
      }
      state.selectedPageIndex = pageIndex;
      result = { selected: pageIndex };
      break;
    }

    case "tabs.close": {
      const pageIndex = Number(input.pageIndex);
      const pages = await orderedPages(context, state);
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pages.length) {
        throw new Error("Tab was not found.");
      }

      const tabId = await identifyPage(pages[pageIndex]);
      await pages[pageIndex].close();
      state.tabOrder = state.tabOrder.filter((id) => id !== tabId);
      state.selectedPageIndex = Math.max(0, Math.min(pageIndex, state.tabOrder.length - 1));
      result = { closed: pageIndex };
      break;
    }

    case "page.navigate": {
      if (!isHttpUrl(input.url)) throw new Error("A valid HTTP or HTTPS URL is required.");
      result = await withPage(context, input, state, async (page) => {
        const response = await page.goto(input.url, { waitUntil: "domcontentloaded", timeout: 20_000 });
        return { navigated: true, url: page.url(), status: response?.status() ?? null };
      });
      break;
    }

    case "page.back":
      result = await withPage(context, input, state, async (page) => ({
        navigated: Boolean(await page.goBack({ waitUntil: "commit", timeout: 20_000 })),
      }));
      break;

    case "page.reload":
      result = await withPage(context, input, state, async (page) => {
        await page.reload({ waitUntil: "domcontentloaded", timeout: 20_000 });
        return { reloaded: true, url: page.url() };
      });
      break;

    case "page.snapshot":
      result = await withPage(context, input, state, async (page) => ({
        title: await page.title(),
        url: page.url(),
        text: (await page.locator("body").innerText({ timeout: 5_000 })).slice(0, MAX_TEXT_CHARS),
      }));
      break;

    case "page.screenshot":
      result = await withPage(context, input, state, async (page) => {
        const image = Buffer.from(await page.screenshot({ type: "png", fullPage: false }));
        if (image.byteLength > MAX_SCREENSHOT_BYTES) {
          throw new Error("Screenshot exceeds the 5 MB response limit.");
        }
        return { mimeType: "image/png", data: image.toString("base64") };
      });
      break;

    case "page.click": {
      const selector = requireNonEmptyString(input.selector, "selector", 1_000);
      result = await withPage(context, input, state, async (page) => {
        await page.locator(selector).first().click({ timeout: 10_000 });
        return { clicked: selector };
      });
      break;
    }

    case "page.type": {
      const selector = requireNonEmptyString(input.selector, "selector", 1_000);
      if (typeof input.text !== "string" || input.text.length > 10_000) {
        throw new Error("text must be a string of at most 10000 characters.");
      }
      result = await withPage(context, input, state, async (page) => {
        await page.locator(selector).first().fill(input.text, { timeout: 10_000 });
        return { typed: true, selector };
      });
      break;
    }

    case "page.press": {
      const key = requireNonEmptyString(input.key, "key", 32);
      result = await withPage(context, input, state, async (page) => {
        await page.keyboard.press(key);
        return { pressed: key };
      });
      break;
    }

    case "page.selectOption": {
      const selector = requireNonEmptyString(input.selector, "selector", 1_000);
      if (typeof input.value !== "string" || input.value.length > 1_000) {
        throw new Error("value must be a string of at most 1000 characters.");
      }
      result = await withPage(context, input, state, async (page) => ({
        selected: await page.locator(selector).first().selectOption(input.value, { timeout: 10_000 }),
      }));
      break;
    }

    case "page.waitFor": {
      const selector = typeof input.selector === "string" ? input.selector : undefined;
      const text = typeof input.text === "string" ? input.text : undefined;
      if (!selector && !text) throw new Error("Provide selector or text.");

      const rawTimeout = Number(input.timeoutMs ?? 5_000);
      const timeoutMs = Number.isFinite(rawTimeout) ? Math.min(10_000, Math.max(100, rawTimeout)) : 5_000;
      result = await withPage(context, input, state, async (page) => {
        try {
          if (selector) {
            await page.locator(selector).first().waitFor({ state: "visible", timeout: timeoutMs });
          } else {
            await page.getByText(text!, { exact: false }).first().waitFor({ state: "visible", timeout: timeoutMs });
          }
          return { matched: true };
        } catch {
          return { matched: false };
        }
      });
      break;
    }

    default:
      throw new Error("Unsupported browser operation.");
  }

  return { result, state };
}
