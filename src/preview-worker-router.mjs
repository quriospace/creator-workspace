function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}
async function fingerprint(sessionId) {
  if (!sessionId) return null;
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionId));
    return Array.from(new Uint8Array(digest).slice(0, 8), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch { return "unavailable"; }
}
async function handleMcpRequest(fetchMcp, request, logger) {
  const startedAt = Date.now();
  const path = new URL(request.url).pathname;
  const rayId = request.headers.get("cf-ray");
  const requestSessionFingerprint = await fingerprint(request.headers.get("mcp-session-id"));
  try {
    const response = await fetchMcp();
    const responseSessionFingerprint = await fingerprint(response.headers.get("mcp-session-id"));
    if (requestSessionFingerprint || responseSessionFingerprint) logger.log("preview-mcp-session-request", {
      method: request.method, path, status: response.status, rayId,
      durationMs: Date.now() - startedAt, requestSessionFingerprint, responseSessionFingerprint,
    });
    if (response.status >= 500) logger.error("preview-mcp-handler-response-error", {
      method: request.method, path, status: response.status,
      contentType: response.headers.get("content-type"), rayId,
      requestSessionFingerprint, responseSessionFingerprint,
      durationMs: Date.now() - startedAt, errorClass: "mcp_handler_http_5xx",
    });
    return response;
  } catch (error) {
    logger.error("preview-mcp-handler-exception", {
      method: request.method, path, rayId, requestSessionFingerprint,
      durationMs: Date.now() - startedAt, errorClass: "mcp_handler_exception",
    });
    throw error;
  }
}
/**
 * @param {{
 * worker: { fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> },
 * mcpHandler: { fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> },
 * mcpSseHandler: { fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> },
 * logger?: { log: (...args: unknown[]) => void, error: (...args: unknown[]) => void }
 * }} dependencies
 */
export function createPreviewWorker({ worker, mcpHandler, mcpSseHandler, logger = console }) {
  return { async fetch(request, workerEnv, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/mcp/health") {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      if (workerEnv.MCP_ENABLED !== "true" || !workerEnv.BROWSER) return json({ status: "unavailable" }, 503);
      return json({ status: "ready", transport: "streamable-http", provider: "cloudflare-browser-run" });
    }
    if (url.pathname === "/mcp") {
      if (workerEnv.MCP_ENABLED !== "true" || !workerEnv.BROWSER) return new Response("Preview browser MCP is unavailable.", { status: 503 });
      if (!["GET", "POST", "DELETE", "OPTIONS"].includes(request.method)) return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, POST, DELETE, OPTIONS" } });
      return handleMcpRequest(() => mcpHandler.fetch(request, workerEnv, ctx), request, logger);
    }
    if (url.pathname === "/sse" || url.pathname === "/sse/message") {
      if (workerEnv.MCP_ENABLED !== "true" || !workerEnv.BROWSER) return new Response("Preview browser MCP is unavailable.", { status: 503 });
      if (!["GET", "POST", "OPTIONS"].includes(request.method)) return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, POST, OPTIONS" } });
      return handleMcpRequest(() => mcpSseHandler.fetch(request, workerEnv, ctx), request, logger);
    }
    return worker.fetch(request, workerEnv, ctx);
  }};
}
