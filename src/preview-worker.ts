import { env } from "cloudflare:workers";
import { createMcpAgent } from "@cloudflare/playwright-mcp";
import worker from "./project-site-worker.js";
import { createPreviewWorker } from "./preview-request-handler.mjs";
import { createPreviewMcpOAuthProvider } from "./preview-mcp-oauth.js";

const browserOptions = {
  capabilities: ["core", "tabs", "wait", "testing"],
  vision: true,
} as unknown as Parameters<typeof createMcpAgent>[1];

const PlaywrightMCP = createMcpAgent(env.BROWSER, browserOptions);
export { PlaywrightMCP as WorkspaceMCP };

const mcpHandler = PlaywrightMCP.serve("/mcp", { binding: "MCP_OBJECT" });
const mcpSseHandler = PlaywrightMCP.serveSSE("/sse", { binding: "MCP_OBJECT" });

export default createPreviewWorker({
  worker,
  oauthProviderFactory: origin => createPreviewMcpOAuthProvider(origin, { worker, mcpHandler, mcpSseHandler }),
});
