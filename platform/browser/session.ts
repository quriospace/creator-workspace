import { DurableObject } from "cloudflare:workers";

import { createBrowserProvider } from "./provider.js";
import type { BrowserProviderEnvironment, BrowserSessionState } from "./contracts.js";
import { isValidSessionId, MAX_ACTIVE_SESSIONS } from "./validation.js";
import { reconcileActiveSessions } from "./directory-accounting.js";

type DurableStub = { fetch(request: Request): Promise<Response> };
type DurableNamespace = { getByName(name: string): DurableStub };
type DirectoryEnvironment = BrowserProviderEnvironment & {
  BROWSER_SESSION_DO: DurableNamespace;
};

const emptyBrowserState = (): BrowserSessionState => ({ selectedPageIndex: 0, tabOrder: [] });
const json = (value: unknown, status = 200) => Response.json(value, { status });

export class BrowserSessionDO extends DurableObject<BrowserProviderEnvironment> {
  private queue: Promise<void> = Promise.resolve();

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
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/internal/")) return json({ error: { code: "not_found", message: "Not found." } }, 404);

    return this.exclusive(async () => {
      try {
        const appSessionId = request.headers.get("x-session-id");
        if (appSessionId && isValidSessionId(appSessionId)) await this.migrateLegacySession(appSessionId);

        if (path === "/internal/create" && request.method === "POST") {
          const body = await request.json() as { sessionId?: string };
          if (!body.sessionId || !isValidSessionId(body.sessionId)) {
            return json({ error: { code: "invalid_session", message: "A valid session ID is required." } }, 400);
          }
          return json(await this.createSession(body.sessionId));
        }
        if (path === "/internal/status" && request.method === "GET") return json(await this.status());
        if (path === "/internal/close" && request.method === "POST") return json(await this.close());
        if (path === "/internal/reset" && request.method === "POST") {
          return json(await this.reset(appSessionId && isValidSessionId(appSessionId) ? appSessionId : undefined));
        }
        if (path === "/internal/operation" && request.method === "POST") {
          const raw = await request.text();
          if (raw.length > 64 * 1024) {
            return json({ error: { code: "body_too_large", message: "Request body is too large." } }, 413);
          }
          let payload: { operation?: string; input?: Record<string, unknown> };
          try {
            payload = JSON.parse(raw);
          } catch {
            return json({ error: { code: "invalid_request", message: "Request body must be valid JSON." } }, 400);
          }
          if (!payload || typeof payload.operation !== "string" || !payload.input ||
              typeof payload.input !== "object" || Array.isArray(payload.input)) {
            return json({ error: { code: "invalid_request", message: "An operation and JSON object input are required." } }, 400);
          }
          return json(await this.operate(payload.operation, payload.input));
        }
        return json({ error: { code: "not_found", message: "Not found." } }, 404);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Browser operation failed.";
        const status = /No active browser session/.test(message) ? 409
          : /expired|does not exist|not found/i.test(message) ? 410
          : /timed out/i.test(message) ? 504
          : /429|capacity|rate limit/i.test(message) ? 429 : 502;
        const code = status === 409 ? "session_missing"
          : status === 410 ? "session_expired"
          : status === 429 ? "provider_capacity" : "browser_error";
        return json({ error: { code, message } }, status);
      }
    });
  }

  // Old Durable Objects stored the Browser Run handle as browserSessionId.
  // Migrate it lazily so still-active sessions keep their provider and tab state.
  private async migrateLegacySession(appSessionId: string): Promise<void> {
    const existingId = await this.ctx.storage.get<string>("providerSessionId");
    const legacyId = await this.ctx.storage.get<string>("browserSessionId");
    if (existingId || !legacyId) return;

    const provider = createBrowserProvider(this.env);
    const status = await provider.status(legacyId);
    if (status.status !== "active") {
      await this.ctx.storage.deleteAll();
      return;
    }

    const selectedPageIndex = await this.ctx.storage.get<number>("selectedPageIndex") ?? 0;
    const tabOrder = await this.ctx.storage.get<string[]>("tabOrder") ?? [];
    await this.ctx.storage.put("sessionId", appSessionId);
    await this.ctx.storage.put("providerSessionId", legacyId);
    await this.ctx.storage.put("startedAt", status.startedAt ?? Date.now());
    await this.ctx.storage.put("browserState", { selectedPageIndex, tabOrder });
    await this.ctx.storage.delete("browserSessionId");
    await this.ctx.storage.delete("selectedPageIndex");
    await this.ctx.storage.delete("tabOrder");
  }

  private async createSession(sessionId: string) {
    const existingId = await this.ctx.storage.get<string>("providerSessionId");
    if (existingId) {
      const status = await createBrowserProvider(this.env).status(existingId);
      if (status.status === "active") {
        return {
          created: false,
          status: "active",
          startedAt: await this.ctx.storage.get<number>("startedAt") ?? status.startedAt ?? null,
          provider: "cloudflare",
        };
      }
    }

    const provider = createBrowserProvider(this.env);
    const created = await provider.create(sessionId);
    await this.ctx.storage.put("sessionId", sessionId);
    await this.ctx.storage.put("providerSessionId", created.providerSessionId);
    await this.ctx.storage.put("startedAt", created.startedAt);
    await this.ctx.storage.put("browserState", emptyBrowserState());
    return { created: true, status: "active", startedAt: created.startedAt, provider: provider.id };
  }

  private async status() {
    const providerSessionId = await this.ctx.storage.get<string>("providerSessionId");
    if (!providerSessionId) return { status: "absent" };

    const provider = createBrowserProvider(this.env);
    const status = await provider.status(providerSessionId);
    if (status.status !== "active") {
      await this.ctx.storage.deleteAll();
      return { status: "expired" };
    }
    return {
      status: "active",
      startedAt: await this.ctx.storage.get<number>("startedAt") ?? status.startedAt ?? null,
      provider: provider.id,
    };
  }

  private async close() {
    const providerSessionId = await this.ctx.storage.get<string>("providerSessionId");
    if (providerSessionId) {
      const provider = createBrowserProvider(this.env);
      if ((await provider.status(providerSessionId)).status === "active") {
        await provider.close(providerSessionId);
      }
    }
    await this.ctx.storage.deleteAll();
    return { status: "closed" };
  }

  private async reset(appSessionId?: string) {
    const sessionId = await this.ctx.storage.get<string>("sessionId") ?? appSessionId;
    await this.close();
    if (!sessionId) throw new Error("Browser session identity is missing; close and create a new session.");
    return this.createSession(sessionId);
  }

  private async operate(operation: string, input: Record<string, unknown>) {
    const providerSessionId = await this.ctx.storage.get<string>("providerSessionId");
    if (!providerSessionId) throw new Error("No active browser session. Create a session first.");

    const provider = createBrowserProvider(this.env);
    const state = await this.ctx.storage.get<BrowserSessionState>("browserState") ?? emptyBrowserState();
    const result = await provider.execute(providerSessionId, operation, input, state);
    await this.ctx.storage.put("browserState", result.state);
    return result.result;
  }
}

export class BrowserSessionDirectoryDO extends DurableObject<DirectoryEnvironment> {
  private queue: Promise<void> = Promise.resolve();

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
    const path = new URL(request.url).pathname;

    if (path === "/internal/release" && request.method === "POST") {
      return this.exclusive(async () => {
        const body = await request.json() as { sessionId?: string };
        const active = (await this.ctx.storage.get<string[]>("activeSessions") ?? [])
          .filter((id) => id !== body.sessionId);
        await this.ctx.storage.put("activeSessions", active);
        return json({ released: true });
      });
    }

    if (path === "/internal/register" && request.method === "POST") {
      return this.exclusive(async () => {
        const body = await request.json() as { sessionId?: string };
        if (!body.sessionId || !isValidSessionId(body.sessionId)) {
          return json({ error: { code: "invalid_session", message: "A valid session ID is required." } }, 400);
        }

        const active = await this.ctx.storage.get<string[]>("activeSessions") ?? [];
        let sessionStatus: { status?: string } | undefined;
        try {
          const sessionResponse = await this.env.BROWSER_SESSION_DO.getByName(body.sessionId).fetch(
            new Request("https://session.internal/internal/status", {
              headers: { "x-session-id": body.sessionId },
            }),
          );
          if (sessionResponse.ok) sessionStatus = await sessionResponse.json() as { status?: string };
        } catch {
          // A provider/transport failure is unknown, never evidence of expiration.
        }

        if (sessionStatus?.status === "active") {
          if (!active.includes(body.sessionId)) {
            await this.ctx.storage.put("activeSessions", [...active, body.sessionId]);
          }
          return json({ registered: true, status: "active" });
        }
        if (sessionStatus?.status === "absent" || sessionStatus?.status === "expired") {
          if (active.includes(body.sessionId)) {
            await this.ctx.storage.put("activeSessions", active.filter((id) => id !== body.sessionId));
          }
          return json({ registered: false, status: sessionStatus.status });
        }

        return json({ registered: active.includes(body.sessionId), status: "unknown" });
      });
    }

    if (path !== "/internal/create" || request.method !== "POST") {
      return json({ error: { code: "not_found", message: "Not found." } }, 404);
    }

    return this.exclusive(async () => {
      const previous = await this.ctx.storage.get<string[]>("activeSessions") ?? [];
      const active = await reconcileActiveSessions(previous, async (sessionId) => {
        const response = await this.env.BROWSER_SESSION_DO.getByName(sessionId).fetch(
          new Request("https://session.internal/internal/status", {
            headers: { "x-session-id": sessionId },
          }),
        );
        if (!response.ok) return "unknown";
        const status = await response.json() as { status?: string };
        if (status.status === "active") return "active";
        if (status.status === "absent" || status.status === "expired") return "inactive";
        return "unknown";
      });

      await this.ctx.storage.put("activeSessions", active);
      const configured = Number(this.env.BROWSER_MAX_SESSIONS ?? MAX_ACTIVE_SESSIONS);
      const limit = Number.isInteger(configured) && configured > 0
        ? Math.min(configured, MAX_ACTIVE_SESSIONS)
        : MAX_ACTIVE_SESSIONS;

      if (active.length >= limit) {
        return json({
          error: { code: "session_capacity_reached", message: "Browser session capacity reached (" + limit + ")." },
        }, 429);
      }

      const sessionId = crypto.randomUUID();
      await this.ctx.storage.put("activeSessions", [...active, sessionId]);

      try {
        const response = await this.env.BROWSER_SESSION_DO.getByName(sessionId).fetch(
          new Request("https://session.internal/internal/create", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-session-id": sessionId,
            },
            body: JSON.stringify({ sessionId }),
          }),
        );
        const result = await response.json() as Record<string, unknown>;
        if (!response.ok) {
          await this.ctx.storage.put("activeSessions", active);
          return json(result, response.status);
        }
        return json({ sessionId, ...result }, 201);
      } catch (error) {
        await this.ctx.storage.put("activeSessions", active);
        throw error;
      }
    });
  }
}
