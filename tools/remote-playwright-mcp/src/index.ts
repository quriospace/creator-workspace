import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { createMcpAgent } from "@cloudflare/playwright-mcp";

import { verifyAccessToken } from "./access";
import { verifyBearerToken } from "./bearer";
import { resolveMcpRuntimeConfig } from "./config";

// Cloudflare Playwright MCP 0.0.6 is aligned with upstream 0.0.30.
// In this version, testing is a capability while vision is a separate option.
// Network mocking and browser storage tools are not available in this release.
const browserOptions = {
  capabilities: ["core", "tabs", "wait", "testing"],
  vision: true,
} as unknown as Parameters<typeof createMcpAgent>[1];

export const PlaywrightMCP = createMcpAgent(env.BROWSER, browserOptions);

export class DiagnosticMCP extends McpAgent<Cloudflare.Env> {
  server = new McpServer({
    name: "creator-workspace-playwright-mcp-diagnostics",
    version: "1.0.0",
  });

  async init() {
    this.server.tool(
      "ping",
      "Check that the remote MCP endpoint is connected. This tool does not control a browser.",
      {},
      async () => ({
        content: [{ type: "text", text: "pong — remote MCP connection is working" }],
      }),
    );
  }
}

const diagnosticHandler = DiagnosticMCP.serve("/mcp", {
  binding: "DIAGNOSTIC_MCP_OBJECT",
});
const browserHandler = PlaywrightMCP.serve("/mcp", {
  binding: "MCP_OBJECT",
});

export default {
  async fetch(
    request: Request,
    workerEnv: Cloudflare.Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname !== "/mcp") {
      return new Response("Not Found", { status: 404 });
    }

    if (!["GET", "POST", "DELETE"].includes(request.method)) {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET, POST, DELETE" },
      });
    }

    const runtime = resolveMcpRuntimeConfig(workerEnv);
    if (!runtime.ok) {
      return new Response("MCP service configuration is invalid.", { status: 503 });
    }

    if (runtime.config.authMode === "bearer") {
      const bearer = await verifyBearerToken(
        request.headers.get("authorization"),
        workerEnv.REMOTE_BROWSER_BEARER_TOKEN,
      );
      if (bearer === "not-configured") {
        return new Response("MCP bearer authentication is not configured.", {
          status: 503,
        });
      }
      if (!bearer) {
        return new Response("Unauthorized.", {
          status: 401,
          headers: { "WWW-Authenticate": 'Bearer realm="remote-playwright-mcp"' },
        });
      }
    } else if (runtime.config.authMode === "access") {
      const access = await verifyAccessToken(
        request.headers.get("cf-access-jwt-assertion"),
        workerEnv,
      );

      if (!access.ok) {
        if (access.reason === "not-configured") {
          return new Response("MCP Access authentication is not configured.", {
            status: 503,
          });
        }

        return new Response("Unauthorized.", {
          status: 401,
          headers: { "WWW-Authenticate": 'Bearer realm="remote-playwright-mcp"' },
        });
      }
    }

    // Browser mode is independently configurable. Use authentication when
    // desired; "none" is intentionally available for controlled experiments.
    return runtime.config.browserEnabled
      ? browserHandler.fetch(request, workerEnv, ctx)
      : diagnosticHandler.fetch(request, workerEnv, ctx);
  },
};
