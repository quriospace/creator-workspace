import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { chromium, type Browser, type BrowserContext } from "playwright";

import { executeBrowserOperation } from "../operations.js";

const token = process.env.BROWSER_API_TOKEN ?? "";
const authMode = (process.env.BROWSER_API_AUTH_MODE ?? "bearer").trim().toLowerCase();
const port = Number(process.env.PORT ?? 8788);
const maxSessions = Number(process.env.BROWSER_MAX_SESSIONS ?? 3);
const idleTimeoutMs = Number(process.env.BROWSER_IDLE_TIMEOUT_MS ?? 600_000);
const maxBodyBytes = 64 * 1024;

if (authMode !== "bearer" && authMode !== "none") {
  throw new Error("BROWSER_API_AUTH_MODE must be bearer or none.");
}
if (authMode === "bearer" && token.length < 32) {
  throw new Error("BROWSER_API_TOKEN must contain at least 32 characters in bearer mode.");
}
if (!Number.isSafeInteger(maxSessions) || maxSessions < 1 || maxSessions > 20) {
  throw new Error("BROWSER_MAX_SESSIONS must be between 1 and 20.");
}
if (!Number.isSafeInteger(idleTimeoutMs) || idleTimeoutMs < 60_000) {
  throw new Error("BROWSER_IDLE_TIMEOUT_MS must be at least 60000.");
}

type Session = {
  context: BrowserContext;
  startedAt: number;
  lastUsed: number;
  queue: Promise<void>;
};

const sessions = new Map<string, Session>();
let browser: Browser;
let creatingSessions = 0;
let totalOperations = 0;
let failedOperations = 0;
let createdSessions = 0;
let closedSessions = 0;
let capacityRejections = 0;
let totalRequests = 0;
let totalRequestDurationMs = 0;

function sendJson(response: any, value: unknown, status = 200): void {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}

function isAuthorized(request: any): boolean {
  if (authMode === "none") return true;
  const authorization = String(request.headers.authorization ?? "");
  if (!authorization.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function readJson(request: any): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > maxBodyBytes) {
      throw Object.assign(new Error("Request body is too large."), { status: 413 });
    }
  }
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}

async function exclusive<T>(session: Session, work: () => Promise<T>): Promise<T> {
  const previous = session.queue;
  let release!: () => void;
  session.queue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

async function closeSession(sessionId: string): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) return;

  await exclusive(session, async () => {
    if (sessions.get(sessionId) !== session) return;
    sessions.delete(sessionId);
    closedSessions += 1;
    await session.context.close().catch(() => undefined);
  });
}

const server = createServer(async (request, response) => {
  const startedAt = Date.now();
  response.on("finish", () => {
    totalRequests += 1;
    totalRequestDurationMs += Date.now() - startedAt;
  });

  try {
    if (request.url === "/health" && request.method === "GET") {
      return sendJson(response, {
        ok: true,
        provider: "self-hosted-playwright",
        activeSessions: sessions.size,
        maxSessions,
        uptimeSeconds: Math.floor(process.uptime()),
      });
    }

    if (!isAuthorized(request)) return sendJson(response, { error: "Unauthorized." }, 401);

    if (request.url === "/metrics" && request.method === "GET") {
      return sendJson(response, {
        activeSessions: sessions.size,
        maxSessions,
        createdSessions,
        closedSessions,
        capacityRejections,
        totalOperations,
        failedOperations,
        totalRequests,
        averageRequestDurationMs: totalRequests
          ? Math.round(totalRequestDurationMs / totalRequests)
          : 0,
        uptimeSeconds: Math.floor(process.uptime()),
      });
    }

    const match = String(request.url).match(/^\/sessions(?:\/([0-9a-f-]{36})(?:\/(operations))?)?$/i);
    if (!match) return sendJson(response, { error: "Not found." }, 404);

    const sessionId = match[1];

    if (!sessionId && request.method === "POST") {
      const body = await readJson(request);
      const requestedId = String(body.sessionId ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(requestedId)) {
        return sendJson(response, { error: "Invalid session ID." }, 400);
      }

      const existing = sessions.get(requestedId);
      if (existing) {
        existing.lastUsed = Date.now();
        return sendJson(response, {
          providerSessionId: requestedId,
          startedAt: existing.startedAt,
          created: false,
        });
      }

      if (sessions.size + creatingSessions >= maxSessions) {
        capacityRejections += 1;
        return sendJson(response, { error: "Browser provider capacity reached." }, 429);
      }

      creatingSessions += 1;
      let context: BrowserContext | undefined;
      try {
        context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        await context.newPage();

        const session: Session = {
          context,
          startedAt: Date.now(),
          lastUsed: Date.now(),
          queue: Promise.resolve(),
        };
        sessions.set(requestedId, session);
        createdSessions += 1;
        return sendJson(response, {
          providerSessionId: requestedId,
          startedAt: session.startedAt,
          created: true,
        }, 201);
      } catch (error) {
        await context?.close().catch(() => undefined);
        throw error;
      } finally {
        creatingSessions -= 1;
      }
    }

    if (!sessionId) return sendJson(response, { error: "Not found." }, 404);
    const session = sessions.get(sessionId);
    if (!session) return sendJson(response, { error: "Session not found." }, 404);

    if (request.method === "GET" && !match[2]) {
      return sendJson(response, { status: "active", startedAt: session.startedAt });
    }

    if (request.method === "DELETE" && !match[2]) {
      await closeSession(sessionId);
      return sendJson(response, { status: "closed" });
    }

    if (request.method === "POST" && match[2]) {
      const body = await readJson(request);
      if (typeof body.operation !== "string" || !body.input ||
          typeof body.input !== "object" || Array.isArray(body.input)) {
        return sendJson(response, { error: "An operation and JSON object input are required." }, 400);
      }

      return exclusive(session, async () => {
        if (sessions.get(sessionId) !== session) {
          return sendJson(response, { error: "Session not found." }, 404);
        }

        try {
          const result = await executeBrowserOperation(
            session.context,
            body.operation as string,
            body.input as Record<string, unknown>,
            (body.state as any) ?? { selectedPageIndex: 0, tabOrder: [] },
          );
          session.lastUsed = Date.now();
          totalOperations += 1;
          return sendJson(response, result);
        } catch (error) {
          failedOperations += 1;
          throw error;
        }
      });
    }

    return sendJson(response, { error: "Method not allowed." }, 405);
  } catch (error) {
    const status = Number((error as any)?.status) ||
      (/429|capacity/i.test(String((error as Error)?.message)) ? 429 : 500);
    sendJson(response, {
      error: error instanceof Error ? error.message : "Browser service error.",
    }, status);
  }
});

async function shutdown(): Promise<void> {
  server.close();
  await Promise.all([...sessions.keys()].map(closeSession));
  if (browser) await browser.close();
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());

const idleReaper = setInterval(() => {
  const cutoff = Date.now() - idleTimeoutMs;
  for (const [sessionId, session] of sessions) {
    if (session.lastUsed < cutoff) void closeSession(sessionId);
  }
}, 30_000);
idleReaper.unref();

browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

server.listen(port, "0.0.0.0", () => {
  process.stdout.write(JSON.stringify({
    event: "browser_provider_started",
    port,
    maxSessions,
    idleTimeoutMs,
  }) + "\n");
});
