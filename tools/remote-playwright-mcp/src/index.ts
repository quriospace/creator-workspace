import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { createMcpAgent } from "@cloudflare/playwright-mcp";

import { verifyAccessToken } from "./access";
import { resolveMcpRuntimeConfig } from "./config";

const moduleConfig = resolveMcpRuntimeConfig(env);
const browserOptions = {
  capabilities: ["core", "tabs", "wait"],
  ...(moduleConfig.ok && moduleConfig.config.browserEnabled
    ? {
        // The Cloudflare package's runtime accepts the shared Playwright
        // network config, although its public createMcpAgent type omits it.
        network: { allowedOrigins: moduleConfig.config.allowedOrigins },
      }
    : {}),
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

    if (runtime.config.authMode === "access") {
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

    // Anonymous mode is deliberately restricted to a tiny diagnostic MCP
    // server. Browser tools are served only when Access authentication is on.
    return runtime.config.browserEnabled
      ? browserHandler.fetch(request, workerEnv, ctx)
      : diagnosticHandler.fetch(request, workerEnv, ctx);
  },
};
