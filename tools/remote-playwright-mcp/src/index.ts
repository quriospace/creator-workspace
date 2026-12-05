import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { z } from "zod";

import { verifyAccessToken } from "./access";
import { verifyBearerToken } from "./bearer";
import { resolveMcpRuntimeConfig } from "./config";
import { BrowserSessionDO, BrowserSessionDirectoryDO } from "./browser-session";
import { isValidSessionId, parsePageIndex } from "./validation";

type SessionOperation = "tabs.list" | "tabs.open" | "tabs.select" | "tabs.close" |
  "page.navigate" | "page.back" | "page.reload" | "page.snapshot" |
  "page.screenshot" | "page.click" | "page.type" | "page.press" |
  "page.selectOption" | "page.waitFor";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

async function createSession(environment: Cloudflare.Env): Promise<any> {
  const directory = environment.BROWSER_SESSION_DIRECTORY.getByName("browser-session-directory");
  const response = await directory.fetch(new Request("https://browser-session-directory.internal/internal/create", { method: "POST" }));
  const result = await response.json() as any;
  if (!response.ok) throw new Error(result?.error?.message ?? "Unable to create browser session.");
  return result;
}

async function callSession(
  environment: Cloudflare.Env,
  sessionId: string,
  action: "status" | "close" | "reset" | "operation",
  payload?: { operation: SessionOperation; input?: Record<string, unknown> },
): Promise<any> {
  if (!isValidSessionId(sessionId)) throw new Error("Invalid browser session ID.");
  const stub = environment.BROWSER_SESSION_DO.getByName(sessionId);
  const method = action === "status" ? "GET" : "POST";
  const response = await stub.fetch(new Request("https://browser-session.internal/internal/" + action, {
    method,
    headers: payload ? { "content-type": "application/json" } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  }));
  const result = await response.json() as any;
  if (!response.ok) throw new Error(result?.error?.message ?? "Browser session request failed.");
  return result;
}

function mcpText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

function registerBrowserTools(server: McpServer, environment: Cloudflare.Env) {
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
    mcpText(await callSession(environment, sessionId, "operation", { operation: "tabs.list" })));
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

export class PlaywrightMCP extends McpAgent<Cloudflare.Env> {
  server = new McpServer({
    name: "creator-workspace-browser-service",
    version: "2.0.0",
  });

  async init() {
    registerBrowserTools(this.server, this.env);
  }
}

export class DiagnosticMCP extends McpAgent<Cloudflare.Env> {
  server = new McpServer({
    name: "creator-workspace-browser-diagnostics",
    version: "2.0.0",
  });

  async init() {
    this.server.tool(
      "ping",
      "Check that the remote MCP endpoint is connected. This tool does not control a browser.",
      {},
      async () => ({ content: [{ type: "text", text: "pong — remote MCP connection is working" }] }),
    );
  }
}

const diagnosticHandler = DiagnosticMCP.serve("/mcp", { binding: "DIAGNOSTIC_MCP_OBJECT" });
const browserHandler = PlaywrightMCP.serve("/mcp", { binding: "MCP_OBJECT" });

async function authorize(request: Request, workerEnv: Cloudflare.Env): Promise<Response | null> {
  const runtime = resolveMcpRuntimeConfig(workerEnv);
  if (!runtime.ok) return new Response("MCP service configuration is invalid.", { status: 503 });

  if (runtime.config.authMode === "bearer") {
    const result = await verifyBearerToken(
      request.headers.get("authorization"),
      workerEnv.REMOTE_BROWSER_BEARER_TOKEN,
    );
    if (result === "not-configured") return new Response("MCP bearer authentication is not configured.", { status: 503 });
    if (!result) return new Response("Unauthorized.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer realm="remote-browser-service"' },
    });
  } else if (runtime.config.authMode === "access") {
    const result = await verifyAccessToken(request.headers.get("cf-access-jwt-assertion"), workerEnv);
    if (!result.ok) {
      if (result.reason === "not-configured") return new Response("MCP Access authentication is not configured.", { status: 503 });
      return new Response("Unauthorized.", {
        status: 401,
        headers: { "WWW-Authenticate": 'Bearer realm="remote-browser-service"' },
      });
    }
  }
  return null;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 16 * 1024) throw new Error("Request body is too large.");
  const text = await request.text();
  if (text.length > 16 * 1024) throw new Error("Request body is too large.");
  if (!text) return {};
  const value = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Request body must be a JSON object.");
  return value as Record<string, unknown>;
}

async function api(request: Request, workerEnv: Cloudflare.Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/v1/sessions" && request.method === "POST") {
    return json(await createSession(workerEnv), 201);
  }

  const match = url.pathname.match(/^\/api\/v1\/sessions\/([0-9a-f-]{36})(?:\/(.*))?$/i);
  if (!match || !isValidSessionId(match[1])) return json({ error: { code: "not_found", message: "Not found." } }, 404);
  const sessionId = match[1];
  const route = match[2] ?? "";
  const pageIndex = url.searchParams.has("pageIndex") ? parsePageIndex(Number(url.searchParams.get("pageIndex"))) : undefined;
  const pageInput = pageIndex === undefined ? {} : { pageIndex };

  if (!route && request.method === "GET") return json(await callSession(workerEnv, sessionId, "status"));
  if (!route && request.method === "DELETE") return json(await callSession(workerEnv, sessionId, "close"));
  if (route === "reset" && request.method === "POST") return json(await callSession(workerEnv, sessionId, "reset"));

  let operation: SessionOperation | undefined;
  let input: Record<string, unknown> = pageInput;
  if (route === "tabs" && request.method === "GET") operation = "tabs.list";
  else if (route === "tabs" && request.method === "POST") { operation = "tabs.open"; input = await readJson(request); }
  else if (route === "navigate" && request.method === "POST") { operation = "page.navigate"; input = { ...pageInput, ...await readJson(request) }; }
  else if (route === "back" && request.method === "POST") operation = "page.back";
  else if (route === "reload" && request.method === "POST") operation = "page.reload";
  else if (route === "snapshot" && request.method === "GET") operation = "page.snapshot";
  else if (route === "screenshot" && request.method === "GET") operation = "page.screenshot";
  else if (route === "click" && request.method === "POST") { operation = "page.click"; input = { ...pageInput, ...await readJson(request) }; }
  else if (route === "type" && request.method === "POST") { operation = "page.type"; input = { ...pageInput, ...await readJson(request) }; }
  else if (route === "press" && request.method === "POST") { operation = "page.press"; input = { ...pageInput, ...await readJson(request) }; }
  else if (route === "select-option" && request.method === "POST") { operation = "page.selectOption"; input = { ...pageInput, ...await readJson(request) }; }
  else if (route === "wait" && request.method === "POST") { operation = "page.waitFor"; input = { ...pageInput, ...await readJson(request) }; }
  else {
    const tabMatch = route.match(/^tabs\/(\d+)(?:\/(select))?$/);
    if (tabMatch && tabMatch[2] === "select" && request.method === "POST") {
      operation = "tabs.select";
      input = { pageIndex: Number(tabMatch[1]) };
    } else if (tabMatch && !tabMatch[2] && request.method === "DELETE") {
      operation = "tabs.close";
      input = { pageIndex: Number(tabMatch[1]) };
    }
  }

  if (!operation) return json({ error: { code: "not_found", message: "Not found." } }, 404);
  return json(await callSession(workerEnv, sessionId, "operation", { operation, input }));
}

export default {
  async fetch(request: Request, workerEnv: Cloudflare.Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname !== "/mcp" && !pathname.startsWith("/api/v1/")) return new Response("Not Found", { status: 404 });
    const allowed = ["GET", "POST", "DELETE"];
    if (!allowed.includes(request.method)) return new Response("Method Not Allowed", { status: 405, headers: { Allow: allowed.join(", ") } });

    const authError = await authorize(request, workerEnv);
    if (authError) return authError;
    const runtime = resolveMcpRuntimeConfig(workerEnv);
    if (!runtime.ok) return new Response("MCP service configuration is invalid.", { status: 503 });

    if (pathname === "/mcp") {
      return runtime.config.browserEnabled
        ? browserHandler.fetch(request, workerEnv, ctx)
        : diagnosticHandler.fetch(request, workerEnv, ctx);
    }
    if (!runtime.config.browserEnabled) return new Response("Browser service is disabled.", { status: 404 });
    try {
      return await api(request, workerEnv);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Browser API request failed.";
      const status = /Invalid browser session ID/.test(message) ? 400
        : /No active browser session/.test(message) ? 409
        : /expired|not found/i.test(message) ? 410
        : /too large/i.test(message) ? 413
        : /configured limit|capacity/i.test(message) ? 429
        : error instanceof SyntaxError ? 400 : 502;
      return json({ error: { code: "browser_error", message } }, status);
    }
  },
};

export { BrowserSessionDO, BrowserSessionDirectoryDO };
