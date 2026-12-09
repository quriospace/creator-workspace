import type { McpEnvironment } from "./environment.js";
import { isValidSessionId } from "./validation.js";

export class BrowserSessionError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "BrowserSessionError";
  }
}

function throwSessionResponse(response: Response, result: any): never {
  throw new BrowserSessionError(
    result?.error?.message ?? "Browser session request failed.",
    response.status,
    result?.error?.code ?? "browser_error",
  );
}

export type SessionOperation =
  | "tabs.list" | "tabs.open" | "tabs.select" | "tabs.close"
  | "page.navigate" | "page.back" | "page.reload" | "page.snapshot" | "page.screenshot"
  | "page.click" | "page.type" | "page.press" | "page.selectOption" | "page.waitFor";

export async function createSession(environment: McpEnvironment, afterCreate?: (sessionId: string) => Promise<void>): Promise<any> {
  const directory = environment.BROWSER_SESSION_DIRECTORY.getByName("browser-session-directory");
  const response = await directory.fetch(new Request("https://directory.internal/internal/create", { method: "POST" }));
  const result = await response.json() as any;
  if (!response.ok) throwSessionResponse(response, result);
  if (afterCreate && typeof result?.sessionId === "string") await afterCreate(result.sessionId);
  return result;
}

export async function callSession(
  environment: McpEnvironment,
  sessionId: string,
  action: "status" | "close" | "reset" | "operation",
  payload?: { operation: SessionOperation; input?: Record<string, unknown> },
): Promise<any> {
  if (!isValidSessionId(sessionId)) throw new Error("Invalid browser session ID.");

  const stub = environment.BROWSER_SESSION_DO.getByName(sessionId);
  const response = await stub.fetch(new Request("https://session.internal/internal/" + action, {
    method: action === "status" ? "GET" : "POST",
    headers: {
      "x-session-id": sessionId,
      ...(payload ? { "content-type": "application/json" } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  }));
  const result = await response.json() as any;
  if (!response.ok) throwSessionResponse(response, result);

  const directory = environment.BROWSER_SESSION_DIRECTORY.getByName("browser-session-directory");
  if (action === "close") {
    await directory.fetch(new Request("https://directory.internal/internal/release", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId }),
    }));
  } else if (action === "status" && result.status === "active") {
    // A status read registers legacy sessions lazily migrated from old storage keys.
    // Normal browser operations never trigger a provider status probe or directory write.
    await directory.fetch(new Request("https://directory.internal/internal/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId }),
    }));
  }

  return result;
}
