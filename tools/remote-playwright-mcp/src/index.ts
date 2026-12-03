import { env } from "cloudflare:workers";
import { createMcpAgent } from "@cloudflare/playwright-mcp";

import { verifyAccessToken } from "./access";

export const PlaywrightMCP = createMcpAgent(env.BROWSER, {
  // Keep the hosted browser surface focused on interactive inspection.
  // File uploads, PDF generation, browser history and vision tools stay disabled.
  capabilities: ["core", "tabs", "wait"],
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

    const access = await verifyAccessToken(
      request.headers.get("cf-access-jwt-assertion"),
      workerEnv,
    );

    if (!access.ok) {
      if (access.reason === "not-configured") {
        return new Response("MCP authentication is not configured.", { status: 503 });
      }

      return new Response("Unauthorized.", {
        status: 401,
        headers: { "WWW-Authenticate": 'Bearer realm="creator-workspace-playwright-mcp"' },
      });
    }

    return PlaywrightMCP.serve("/mcp").fetch(request, workerEnv, ctx);
  },
};
