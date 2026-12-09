import type { BrowserSessionEnvironment } from "./contracts.js";
import { isValidSessionId } from "./validation.js";
const BASE_PATH = "/api/v1/browser-sessions";
const json = (value: unknown, status = 200) => Response.json(value, { status });
function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}
function authorize(request: Request, environment: BrowserSessionEnvironment): Response | null {
  const configured = environment.BROWSER_SESSION_API_TOKEN;
  if (!configured) return new Response("Browser Session API authentication is not configured.", { status: 503 });
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!supplied || !constantTimeEqual(supplied, configured)) {
    return new Response("Unauthorized.", { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="creator-workspace-browser-sessions"' } });
  }
  return null;
}
async function release(environment: BrowserSessionEnvironment, sessionId: string): Promise<void> {
  await environment.BROWSER_SESSION_DIRECTORY.getByName("browser-session-directory").fetch(new Request("https://directory.internal/internal/release", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId }),
  }));
}
export async function handleBrowserSessionApiRequest(request: Request, environment: BrowserSessionEnvironment): Promise<Response> {
  if (environment.BROWSER_SESSION_API_ENABLED !== "true") return new Response("Not Found", { status: 404 });
  const denied = authorize(request, environment);
  if (denied) return denied;
  const url = new URL(request.url);
  if (url.pathname === BASE_PATH && request.method === "POST") {
    return environment.BROWSER_SESSION_DIRECTORY.getByName("browser-session-directory")
      .fetch(new Request("https://directory.internal/internal/create", { method: "POST" }));
  }
  const match = url.pathname.match(/^\/api\/v1\/browser-sessions\/([0-9a-f-]{36})$/i);
  if (!match || !isValidSessionId(match[1])) return json({ error: "Not found." }, 404);
  const sessionId = match[1];
  if (request.method !== "GET" && request.method !== "DELETE") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, DELETE" } });
  }
  const response = await environment.BROWSER_SESSION_DO.getByName(sessionId).fetch(new Request(
    "https://session.internal/internal/" + (request.method === "GET" ? "status" : "close"),
    { method: request.method === "GET" ? "GET" : "POST" },
  ));
  if (!response.ok) return response;
  const result = await response.json() as Record<string, unknown>;
  if (request.method === "DELETE" || result.status === "expired" || result.status === "absent") await release(environment, sessionId);
  return json({ sessionId, ...result });
}
