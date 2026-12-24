import { env } from "cloudflare:workers";
import { createMcpAgent } from "@cloudflare/playwright-mcp";
import { createPreviewMcpOAuthProvider } from "../src/preview-mcp-oauth.ts";
import { createPreviewWorker } from "../src/preview-worker-router.mjs";
import { parseAllowedDomains } from "../src/domain-policy.mjs";

const allowedDomains = parseAllowedDomains(env.BROWSER_MCP_ALLOWED_DOMAINS);
const browserOptions = {
  capabilities: ["core", "tabs", "wait", "testing"],
  vision: true,
  network: { allowedOrigins: allowedDomains },
  browser: { contextOptions: { serviceWorkers: "block" } }
};
const PlaywrightMCP = createMcpAgent(env.BROWSER, browserOptions);
export { PlaywrightMCP as WorkspaceMCP };

const mcpHandler = PlaywrightMCP.serve("/mcp", { binding: "MCP_OBJECT" });
const mcpSseHandler = PlaywrightMCP.serveSSE("/sse", { binding: "MCP_OBJECT" });
const worker = {
  async fetch(request, workerEnv) {
    return workerEnv.ASSETS
      ? workerEnv.ASSETS.fetch(request)
      : new Response("Not Found", { status: 404 });
  }
};

export default createPreviewWorker({
  worker,
  oauthProviderFactory: origin => createPreviewMcpOAuthProvider(origin, { worker, mcpHandler, mcpSseHandler })
});
