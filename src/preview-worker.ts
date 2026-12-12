import { env } from "cloudflare:workers";
import { createMcpAgent } from "@cloudflare/playwright-mcp";
import worker from "./worker.js";

const browserOptions = {
  capabilities: ["core", "tabs", "wait", "testing"],
  vision: true,
} as unknown as Parameters<typeof createMcpAgent>[1];

const PlaywrightMCP = createMcpAgent(env.BROWSER, browserOptions);
export { PlaywrightMCP as WorkspaceMCP };

const mcpHandler = PlaywrightMCP.serve("/mcp", {
  binding: "MCP_OBJECT",
});
const mcpSseHandler = PlaywrightMCP.serveSSE("/sse", {
  binding: "MCP_OBJECT",
});

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

async function mcpSessionFingerprint(sessionId: string | null): Promise<string | null> {
  if (!sessionId) return null;
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionId));
    return Array.from(new Uint8Array(digest).slice(0, 8), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return "unavailable";
  }
}

async function handleMcpRequest(
  fetchMcp: () => Promise<Response>,
  request: Request,
): Promise<Response> {
  const startedAt = Date.now();
  const path = new URL(request.url).pathname;
  const rayId = request.headers.get("cf-ray");
  const requestSessionFingerprint = await mcpSessionFingerprint(request.headers.get("mcp-session-id"));

  try {
    const response = await fetchMcp();
    const responseSessionFingerprint = await mcpSessionFingerprint(response.headers.get("mcp-session-id"));
    if (requestSessionFingerprint || responseSessionFingerprint) {
      console.log("preview-mcp-session-request", {
        method: request.method,
        path,
        status: response.status,
        rayId,
        durationMs: Date.now() - startedAt,
        requestSessionFingerprint,
        responseSessionFingerprint,
      });
    }
    if (response.status >= 500) {
      const responseBody = await response.clone().text().catch(() => "");
      console.error("preview-mcp-handler-response-error", {
        method: request.method,
        path,
        status: response.status,
        contentType: response.headers.get("content-type"),
        rayId,
        requestSessionFingerprint,
        responseSessionFingerprint,
        durationMs: Date.now() - startedAt,
        responseBody: responseBody.slice(0, 4000),
      });
    }
    return response;
  } catch (error) {
    console.error("preview-mcp-handler-exception", {
      method: request.method,
      path,
      rayId,
      requestSessionFingerprint,
      durationMs: Date.now() - startedAt,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack?.slice(0, 4000) : undefined,
    });
    throw error;
  }
}

export default {
  async fetch(
    request: Request,
    workerEnv: { MCP_ENABLED?: string; BROWSER?: unknown } & Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/mcp/health") {
      if (request.method !== "GET") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { Allow: "GET" },
        });
      }

      if (workerEnv.MCP_ENABLED !== "true" || !workerEnv.BROWSER) {
        return json({ status: "unavailable" }, 503);
      }

      return json({
        status: "ready",
        transport: "streamable-http",
        provider: "cloudflare-browser-run",
      });
    }

    if (url.pathname === "/mcp") {
      if (workerEnv.MCP_ENABLED !== "true" || !workerEnv.BROWSER) {
        return new Response("Preview browser MCP is unavailable.", { status: 503 });
      }

      // Let the official handler answer browser-client CORS preflight requests.
      if (!["GET", "POST", "DELETE", "OPTIONS"].includes(request.method)) {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { Allow: "GET, POST, DELETE, OPTIONS" },
        });
      }

      return handleMcpRequest(
        () => mcpHandler.fetch(request, workerEnv, ctx),
        request,
      );
    }

    // Cloudflare Playground documents the legacy SSE endpoint. The same
    // official Playwright MCP agent serves both SSE and Streamable HTTP.
    if (url.pathname === "/sse" || url.pathname === "/sse/message") {
      if (workerEnv.MCP_ENABLED !== "true" || !workerEnv.BROWSER) {
        return new Response("Preview browser MCP is unavailable.", { status: 503 });
      }

      if (!["GET", "POST", "OPTIONS"].includes(request.method)) {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { Allow: "GET, POST, OPTIONS" },
        });
      }

      return handleMcpRequest(
        () => mcpSseHandler.fetch(request, workerEnv, ctx),
        request,
      );
    }

    // Preserve every existing application API and static-asset route.
    return worker.fetch(request, workerEnv as never, ctx);
  },
};
