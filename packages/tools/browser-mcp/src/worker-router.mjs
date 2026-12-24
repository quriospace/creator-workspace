function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function diagnosticText(value, limit = 2000) {
  return String(value ?? "")
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/([?&](?:access_token|refresh_token|client_secret|code|state|token|passphrase|password)=)[^&#\s]*/gi, "$1[REDACTED]")
    .replace(/\b(access_token|refresh_token|client_secret|code|state|password|passphrase|secret|token|authorization|cookie)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "$1$2[REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED_JWT]")
    .slice(0, limit);
}
async function fingerprint(sessionId) {
  if (!sessionId) return null;
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionId));
    return Array.from(new Uint8Array(digest).slice(0, 8), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch { return "unavailable"; }
}
export async function handleMcpRequest(fetchMcp, request, logger = console) {
  const startedAt = Date.now();
  const path = new URL(request.url).pathname;
  const rayId = request.headers.get("cf-ray");
  const requestSessionFingerprint = await fingerprint(request.headers.get("mcp-session-id"));
  try {
    const response = await fetchMcp();
    const responseSessionFingerprint = await fingerprint(response.headers.get("mcp-session-id"));
    if (requestSessionFingerprint || responseSessionFingerprint) logger.log("browser-mcp-session-request", {
      method: request.method, path, status: response.status, rayId,
      durationMs: Date.now() - startedAt, requestSessionFingerprint, responseSessionFingerprint,
    });
    if (response.status >= 500) logger.error("browser-mcp-handler-response-error", {
      method: request.method, path, status: response.status,
      contentType: response.headers.get("content-type"), rayId,
      requestSessionFingerprint, responseSessionFingerprint,
      durationMs: Date.now() - startedAt, errorClass: "mcp_handler_http_5xx",
    });
    return response;
  } catch (error) {
    const exception = error instanceof Error ? error : new Error(String(error));
    logger.error("browser-mcp-handler-exception", {
      method: request.method, path, rayId, requestSessionFingerprint,
      durationMs: Date.now() - startedAt,
      errorClass: diagnosticText(exception.name, 100),
      message: diagnosticText(exception.message, 1000),
      stack: diagnosticText(exception.stack, 4000),
    });
    throw error;
  }
}
/**
 * @param {{
 * worker: { fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> },
 * oauthProviderFactory: (origin: string) => { fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> },
 * logger?: { log: (...args: unknown[]) => void, error: (...args: unknown[]) => void }
 * }} dependencies
 */
export function createBrowserMcpWorker({ worker, oauthProviderFactory, logger = console }) {
  return { async fetch(request, workerEnv, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/mcp/health") {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      if (workerEnv.BROWSER_MCP_ENABLED !== "true" || !workerEnv.BROWSER) return json({ status: "unavailable" }, 503);
      return json({ status: "ready", transport: "streamable-http", provider: "cloudflare-browser-run" });
    }
    const mcpPath = url.pathname === "/mcp" || url.pathname.startsWith("/mcp/") ||
      url.pathname === "/sse" || url.pathname.startsWith("/sse/") ||
      url.pathname.startsWith("/_oauth/") ||
      url.pathname.startsWith("/.well-known/oauth-");
    if (!mcpPath) return worker.fetch(request, workerEnv, ctx);
    if (workerEnv.BROWSER_MCP_ENABLED !== "true" || !workerEnv.BROWSER) {
      return new Response("Browser MCP is unavailable.", { status: 503, headers: { "cache-control": "no-store" } });
    }
    if (typeof oauthProviderFactory !== "function") {
      return new Response("Browser MCP authorization is unavailable.", { status: 503 });
    }
    return oauthProviderFactory(url.origin).fetch(request, workerEnv, ctx);
  }};
}
