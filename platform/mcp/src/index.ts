import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";

import { verifyAccessToken } from "./access.js";
import { verifyBearerToken } from "./bearer.js";
import { resolveMcpRuntimeConfig } from "./config.js";
import { BrowserSessionDO, BrowserSessionDirectoryDO } from "./browser-session.js";
import type { McpEnvironment } from "./environment.js";
import { composeRuntime } from "../../runtime/compose.js";
import { registerRuntimeToolProviders } from "./runtime-tool-adapter.js";
import type { RuntimeToolProvider } from "../../runtime/contracts.js";
import { buildType, capabilityModules, projectCatalog, projectModules } from "../../../src/generated/runtime-registry.js";
import { createBrowserToolProvider } from "./browser-provider.js";
import { platformToolProvider } from "./platform-provider.js";
import { isValidSessionId, parsePageIndex } from "./validation.js";
import { BrowserSessionError, createSession, callSession, type SessionOperation } from "./session-client.js";

function json(data: unknown, status = 200): Response { return Response.json(data, { status }); }

export class WorkspaceMCP extends McpAgent<McpEnvironment> {
  server = new McpServer({
    name: "creator-workspace",
    version: "2.0.0",
  });

  async init() {
    const config = resolveMcpRuntimeConfig(this.env);
    if (!config.ok || !config.config.enabled) throw new Error("Workspace MCP is disabled or misconfigured.");
    const composition = await composeRuntime({ capabilityModules, projectModules }, this.env, buildType, projectCatalog);
    const context = { env: this.env, buildType, projects: projectCatalog, capabilities: composition.capabilityServices, projectServices: composition.projectServices };
    const runtimeProviders: RuntimeToolProvider[] = [];
    const selectedProjectIds = new Set(projectCatalog.map(project => project.id));
    if (config.config.mcpBrowserToolsEnabled) runtimeProviders.push(createBrowserToolProvider(projectModules.filter(module => selectedProjectIds.has(module.id))));
    for (const module of composition.orderedCapabilities) if (composition.activeIds.has(module.id) && module.toolProvider) runtimeProviders.push(module.toolProvider);
    const selected = new Set(projectCatalog.map(project => project.id));
    for (const module of projectModules) if (selected.has(module.id) && module.toolProvider) runtimeProviders.push(module.toolProvider);
    const ids = new Set<string>();
    const toolNames = new Set<string>();
    const providerServer = new Proxy(this.server, {
      get(target, property) {
        if (property === "tool") return (...args: any[]) => {
          const name = args[0];
          if (typeof name !== "string" || !name) throw new Error("MCP tools require a non-empty name.");
          if (toolNames.has(name)) throw new Error("Duplicate MCP tool name: " + name);
          toolNames.add(name);
          return (target.tool as any).apply(target,args);
        };
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as McpServer;
    await registerRuntimeToolProviders(providerServer, runtimeProviders, context);
    for (const provider of [platformToolProvider]) {
      if (ids.has(provider.id)) throw new Error("Duplicate MCP provider ID: " + provider.id);
      ids.add(provider.id);
      await provider.register(providerServer, context);
    }
  }
}

const mcpHandler = WorkspaceMCP.serve("/mcp", { binding: "MCP_OBJECT" });

async function authorize(request: Request, workerEnv: McpEnvironment): Promise<Response | null> {
  const runtime = resolveMcpRuntimeConfig(workerEnv);
  if (!runtime.ok) return new Response("MCP service configuration is invalid.", { status: 503 });

  if (runtime.config.authMode === "bearer") {
    const result = await verifyBearerToken(
      request.headers.get("authorization"),
      workerEnv.MCP_BEARER_TOKEN,
    );
    if (result === "not-configured") return new Response("MCP bearer authentication is not configured.", { status: 503 });
    if (!result) return new Response("Unauthorized.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer realm="creator-workspace-mcp"' },
    });
  } else if (runtime.config.authMode === "access") {
    const result = await verifyAccessToken(request.headers.get("cf-access-jwt-assertion"), workerEnv);
    if (!result.ok) {
      if (result.reason === "not-configured") return new Response("MCP Access authentication is not configured.", { status: 503 });
      return new Response("Unauthorized.", {
        status: 401,
        headers: { "WWW-Authenticate": 'Bearer realm="creator-workspace-mcp"' },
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

async function api(request: Request, workerEnv: McpEnvironment): Promise<Response> {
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

export async function handleMcpRequest(request: Request, workerEnv: McpEnvironment, ctx: ExecutionContext): Promise<Response> {
  const config = resolveMcpRuntimeConfig(workerEnv);
  if (!config.ok) return new Response("MCP service configuration is invalid.", { status: 503 });
  if (!config.config.enabled) return new Response("Not Found", { status: 404 });
  if (!["GET", "POST", "DELETE"].includes(request.method)) return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, POST, DELETE" } });
  const authError = await authorize(request, workerEnv);
  if (authError) return authError;
  return mcpHandler.fetch(request, workerEnv, ctx);
}
export async function handleBrowserApiRequest(request: Request, workerEnv: McpEnvironment): Promise<Response> {
  const config = resolveMcpRuntimeConfig(workerEnv);
  if (!config.ok) return new Response("MCP service configuration is invalid.", { status: 503 });
  if (!config.config.browserEnabled) return new Response("Not Found", { status: 404 });
  const authError = await authorize(request, workerEnv);
  if (authError) return authError;
  try { return await api(request, workerEnv); }
  catch (error) {
    const message = error instanceof Error ? error.message : "Browser API request failed.";
    if (error instanceof BrowserSessionError) {
      return json({ error: { code: error.code, message } }, error.status);
    }
    const status = /Invalid browser session ID/.test(message) ? 400 : /No active browser session/.test(message) ? 409 : /expired|not found/i.test(message) ? 410 : /too large/i.test(message) ? 413 : /429|rate.?limit|capacity/i.test(message) ? 429 : error instanceof SyntaxError ? 400 : 502;
    const code = status === 429 ? "provider_capacity" : status === 409 ? "session_missing" : status === 410 ? "session_expired" : "browser_error";
    return json({ error: { code, message } }, status);
  }
}
export { BrowserSessionDO, BrowserSessionDirectoryDO };
