import { DurableObject } from "cloudflare:workers";
import { createBrowserProvider } from "./provider.js";
import type { BrowserProviderEnvironment } from "./contracts.js";
import { reconcileActiveSessions } from "./directory-accounting.js";
import { isValidSessionId, MAX_ACTIVE_SESSIONS } from "./validation.js";
type DurableStub = { fetch(request: Request): Promise<Response> };
type DurableNamespace = { getByName(name: string): DurableStub };
type DirectoryEnvironment = BrowserProviderEnvironment & { BROWSER_SESSION_DO: DurableNamespace };
const json = (value: unknown, status = 200) => Response.json(value, { status });
const cdpEndpointTemplate = (id: string) =>
  "wss://api.cloudflare.com/client/v4/accounts/{account_id}/browser-run/devtools/browser/" + encodeURIComponent(id);

export class BrowserSessionDO extends DurableObject<BrowserProviderEnvironment> {
  private queue: Promise<void> = Promise.resolve();
  private async exclusive<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.queue; let release!: () => void;
    this.queue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try { return await work(); } finally { release(); }
  }
  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/internal/")) return json({ error: "Not found." }, 404);
    return this.exclusive(async () => {
      try {
        if (path === "/internal/create" && request.method === "POST") {
          const body = await request.json() as { sessionId?: string };
          if (!body.sessionId || !isValidSessionId(body.sessionId)) return json({ error: "A valid application session ID is required." }, 400);
          return json(await this.createSession(body.sessionId));
        }
        if (path === "/internal/status" && request.method === "GET") return json(await this.status());
        if (path === "/internal/close" && request.method === "POST") return json(await this.close());
        return json({ error: "Not found." }, 404);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Browser session operation failed.";
        const status = /429|capacity|rate limit/i.test(message) ? 429 : /timed out/i.test(message) ? 504 : 502;
        return json({ error: message }, status);
      }
    });
  }
  private async createSession(sessionId: string) {
    const existingId = await this.ctx.storage.get<string>("providerSessionId");
    if (existingId) {
      const status = await createBrowserProvider(this.env).status(existingId);
      if (status.status === "active") {
        const startedAt = await this.ctx.storage.get<number>("startedAt") ?? status.startedAt ?? null;
        const keepAliveMs = await this.ctx.storage.get<number>("keepAliveMs") ?? 600_000;
        return { created: false, status: "active", provider: "cloudflare", sessionId,
          providerSessionId: existingId, startedAt, keepAliveMs, cdpEndpointTemplate: cdpEndpointTemplate(existingId) };
      }
    }
    await this.ctx.storage.deleteAll();
    const provider = createBrowserProvider(this.env);
    const created = await provider.create();
    await this.ctx.storage.put("sessionId", sessionId);
    await this.ctx.storage.put("providerSessionId", created.providerSessionId);
    await this.ctx.storage.put("startedAt", created.startedAt);
    await this.ctx.storage.put("keepAliveMs", created.keepAliveMs);
    return { created: true, status: "active", provider: provider.id, sessionId,
      providerSessionId: created.providerSessionId, startedAt: created.startedAt,
      keepAliveMs: created.keepAliveMs, cdpEndpointTemplate: cdpEndpointTemplate(created.providerSessionId) };
  }
  private async status() {
    const providerSessionId = await this.ctx.storage.get<string>("providerSessionId");
    if (!providerSessionId) return { status: "absent" };
    const provider = createBrowserProvider(this.env);
    const status = await provider.status(providerSessionId);
    if (status.status !== "active") {
      await this.ctx.storage.deleteAll();
      return { status: "expired", providerSessionId };
    }
    return { status: "active", provider: provider.id,
      sessionId: await this.ctx.storage.get<string>("sessionId") ?? null,
      providerSessionId, startedAt: await this.ctx.storage.get<number>("startedAt") ?? status.startedAt ?? null,
      keepAliveMs: await this.ctx.storage.get<number>("keepAliveMs") ?? 600_000,
      cdpEndpointTemplate: cdpEndpointTemplate(providerSessionId) };
  }
  private async close() {
    const providerSessionId = await this.ctx.storage.get<string>("providerSessionId");
    if (!providerSessionId) return { status: "closed", alreadyClosed: true };
    const provider = createBrowserProvider(this.env);
    if ((await provider.status(providerSessionId)).status === "active") await provider.close(providerSessionId);
    await this.ctx.storage.deleteAll();
    return { status: "closed", providerSessionId, providerReleaseVerified: true };
  }
}

export class BrowserSessionDirectoryDO extends DurableObject<DirectoryEnvironment> {
  private queue: Promise<void> = Promise.resolve();
  private async exclusive<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.queue; let release!: () => void;
    this.queue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try { return await work(); } finally { release(); }
  }
  private async sessionStatus(id: string): Promise<"active" | "inactive" | "unknown"> {
    try {
      const response = await this.env.BROWSER_SESSION_DO.getByName(id).fetch(new Request("https://session.internal/internal/status"));
      if (!response.ok) return "unknown";
      const result = await response.json() as { status?: string };
      if (result.status === "active") return "active";
      if (result.status === "absent" || result.status === "expired") return "inactive";
      return "unknown";
    } catch { return "unknown"; }
  }
  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === "/internal/release" && request.method === "POST") {
      return this.exclusive(async () => {
        const body = await request.json() as { sessionId?: string };
        const active = (await this.ctx.storage.get<string[]>("activeSessions") ?? []).filter(id => id !== body.sessionId);
        await this.ctx.storage.put("activeSessions", active);
        return json({ released: true });
      });
    }
    if (path !== "/internal/create" || request.method !== "POST") return json({ error: "Not found." }, 404);
    return this.exclusive(async () => {
      const previous = await this.ctx.storage.get<string[]>("activeSessions") ?? [];
      const active = await reconcileActiveSessions(previous, id => this.sessionStatus(id));
      await this.ctx.storage.put("activeSessions", active);
      if (active.length >= MAX_ACTIVE_SESSIONS) {
        return json({ error: { code: "session_capacity_reached", message: "A Browser Run session is already allocated by this Kit deployment." } }, 429);
      }
      const sessionId = crypto.randomUUID();
      await this.ctx.storage.put("activeSessions", [...active, sessionId]);
      try {
        const response = await this.env.BROWSER_SESSION_DO.getByName(sessionId).fetch(new Request("https://session.internal/internal/create", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId }),
        }));
        const result = await response.json() as Record<string, unknown>;
        if (!response.ok) { await this.ctx.storage.put("activeSessions", active); return json(result, response.status); }
        return json(result, 201);
      } catch (error) {
        await this.ctx.storage.put("activeSessions", active);
        throw error;
      }
    });
  }
}
