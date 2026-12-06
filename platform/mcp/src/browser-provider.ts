import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpToolProvider } from "./contracts.js";
import type { McpEnvironment } from "./environment.js";
import { createSession, callSession, mcpText } from "./session-client.js";
function registerBrowserTools(server: McpServer, environment: McpEnvironment) {
  const register = (
    name: string,
    description: string,
    schema: Record<string, z.ZodTypeAny>,
    handler: (args: any) => Promise<any>,
  ) => {
    server.tool(name, description, schema, async (args) => {
      try {
        return await handler(args);
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Browser operation failed." }],
        };
      }
    });
  };
  const session = z.string().uuid().describe("Opaque session ID returned by browser_session_create.");
  const pageIndex = z.number().int().min(0).optional().describe("Optional zero-based tab index; defaults to the selected tab.");

  register("browser_session_create", "Create or reuse a durable remote browser session. Save the returned sessionId for later tools and REST calls.", {}, async () => {
    return mcpText(await createSession(environment));
  });
  register("browser_session_status", "Check whether a browser session is active or has expired.", { sessionId: session }, async ({ sessionId }) =>
    mcpText(await callSession(environment, sessionId, "status")));
  register("browser_session_reset", "Close and replace the browser in an existing session, clearing its tabs and page state.", { sessionId: session }, async ({ sessionId }) =>
    mcpText(await callSession(environment, sessionId, "reset")));
  register("browser_session_close", "Close the remote browser and release its Browser Run session.", { sessionId: session }, async ({ sessionId }) =>
    mcpText(await callSession(environment, sessionId, "close")));

  register("browser_tabs_list", "List tabs in the selected browser session.", { sessionId: session }, async ({ sessionId }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "tabs.list", input: {} })));
  register("browser_tab_open", "Open a new tab and select it.", { sessionId: session, url: z.string().url().max(2048).optional() }, async ({ sessionId, url }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "tabs.open", input: { url } })));
  register("browser_tab_select", "Select a tab by its current zero-based index.", { sessionId: session, pageIndex: z.number().int().min(0) }, async ({ sessionId, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "tabs.select", input: { pageIndex } })));
  register("browser_tab_close", "Close a tab by its current zero-based index.", { sessionId: session, pageIndex: z.number().int().min(0) }, async ({ sessionId, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "tabs.close", input: { pageIndex } })));

  register("browser_navigate", "Navigate the selected tab to an HTTP or HTTPS URL.", { sessionId: session, url: z.string().url().max(2048), pageIndex }, async ({ sessionId, url, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.navigate", input: { url, pageIndex } })));
  register("browser_navigate_back", "Navigate the selected tab to its previous history entry.", { sessionId: session, pageIndex }, async ({ sessionId, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.back", input: { pageIndex } })));
  register("browser_reload", "Reload the selected tab.", { sessionId: session, pageIndex }, async ({ sessionId, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.reload", input: { pageIndex } })));
  register("browser_snapshot", "Return the selected page title, URL and bounded visible body text.", { sessionId: session, pageIndex }, async ({ sessionId, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.snapshot", input: { pageIndex } })));
  register("browser_screenshot", "Capture the selected tab as a PNG image.", { sessionId: session, pageIndex }, async ({ sessionId, pageIndex }) => {
    const result = await callSession(environment, sessionId, "operation", { operation: "page.screenshot", input: { pageIndex } });
    return {
      content: [
        { type: "image" as const, data: result.data, mimeType: result.mimeType },
        { type: "text" as const, text: "Captured screenshot for browser session " + sessionId + "." },
      ],
    };
  });
  register("browser_click", "Click the first element matching a CSS selector.", { sessionId: session, selector: z.string().min(1).max(1000), pageIndex }, async ({ sessionId, selector, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.click", input: { selector, pageIndex } })));
  register("browser_type", "Fill the first element matching a CSS selector with text.", { sessionId: session, selector: z.string().min(1).max(1000), text: z.string().max(10000), pageIndex }, async ({ sessionId, selector, text, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.type", input: { selector, text, pageIndex } })));
  register("browser_press_key", "Press a keyboard key in the selected tab.", { sessionId: session, key: z.string().min(1).max(32), pageIndex }, async ({ sessionId, key, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.press", input: { key, pageIndex } })));
  register("browser_select_option", "Select a value in a select element identified by CSS selector.", { sessionId: session, selector: z.string().min(1).max(1000), value: z.string().max(1000), pageIndex }, async ({ sessionId, selector, value, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.selectOption", input: { selector, value, pageIndex } })));
  register("browser_wait_for", "Wait for a CSS selector or visible text to appear, up to 10 seconds.", { sessionId: session, selector: z.string().min(1).max(1000).optional(), text: z.string().min(1).max(1000).optional(), timeoutMs: z.number().int().min(100).max(10000).optional(), pageIndex }, async ({ sessionId, selector, text, timeoutMs, pageIndex }) =>
    mcpText(await callSession(environment, sessionId, "operation", { operation: "page.waitFor", input: { selector, text, timeoutMs, pageIndex } })));
}

export const browserToolProvider: McpToolProvider = {
  id: "browser",
  sessions: {
    async create(context) {
      const result = await createSession(context.env as McpEnvironment);
      return { providerId: "browser", id: result.sessionId, metadata: result };
    },
    async get(context, sessionId) {
      try {
        const result = await callSession(context.env as McpEnvironment, sessionId, "status");
        return { providerId: "browser", id: sessionId, metadata: result };
      } catch (error) {
        if (error instanceof Error && /expired|not found|No active browser session/i.test(error.message)) return null;
        throw error;
      }
    },
    async close(context, sessionId) {
      await callSession(context.env as McpEnvironment, sessionId, "close");
    },
  },
  register(server, context) { registerBrowserTools(server, context.env as McpEnvironment); },
};
