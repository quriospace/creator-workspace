import type {
  RuntimeJsonSchemaProperty,
  RuntimeTool,
  RuntimeToolProvider,
} from "../../runtime/contracts.js";
import type { McpEnvironment } from "./environment.js";
import { callSession, createSession } from "./session-client.js";

const sessionIdSchema: RuntimeJsonSchemaProperty = {
  type: "string",
  description: "Opaque browser session ID returned by browser_session_create.",
};
const pageIndexSchema: RuntimeJsonSchemaProperty = {
  type: "integer",
  minimum: 0,
  maximum: 50,
};

function objectSchema(properties: Record<string, RuntimeJsonSchemaProperty>) {
  return {
    type: "object" as const,
    properties,
    required: properties.sessionId ? ["sessionId"] : [],
  };
}

function browserTool(
  name: string,
  description: string,
  properties: Record<string, RuntimeJsonSchemaProperty>,
  execute: (args: Record<string, unknown>, environment: McpEnvironment) => Promise<unknown>,
): RuntimeTool {
  return {
    name,
    description,
    inputSchema: objectSchema(properties),
    execute: (args, context) => execute(args, context.env as McpEnvironment),
  };
}

export const browserToolProvider: RuntimeToolProvider = {
  id: "browser",
  tools: [
    browserTool("browser_session_create", "Create a durable browser session.", {}, (_args, env) => createSession(env)),
    browserTool("browser_session_status", "Check browser session status.", { sessionId: sessionIdSchema },
      (args, env) => callSession(env, String(args.sessionId), "status")),
    browserTool("browser_session_reset", "Replace the browser session and clear its tabs.", { sessionId: sessionIdSchema },
      (args, env) => callSession(env, String(args.sessionId), "reset")),
    browserTool("browser_session_close", "Close and release a browser session.", { sessionId: sessionIdSchema },
      (args, env) => callSession(env, String(args.sessionId), "close")),
    browserTool("browser_tabs_list", "List tabs in a session.", { sessionId: sessionIdSchema },
      (args, env) => callSession(env, String(args.sessionId), "operation", { operation: "tabs.list", input: {} })),
    browserTool("browser_tab_open", "Open and select a new tab.", {
      sessionId: sessionIdSchema,
      url: { type: "string", maxLength: 2048 },
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "tabs.open",
      input: { url: args.url },
    })),
    browserTool("browser_tab_select", "Select a tab by index.", {
      sessionId: sessionIdSchema,
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "tabs.select",
      input: { pageIndex: args.pageIndex },
    })),
    browserTool("browser_tab_close", "Close a tab by index.", {
      sessionId: sessionIdSchema,
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "tabs.close",
      input: { pageIndex: args.pageIndex },
    })),
    browserTool("browser_navigate", "Navigate to an HTTP or HTTPS URL.", {
      sessionId: sessionIdSchema,
      url: { type: "string", maxLength: 2048 },
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.navigate",
      input: { url: args.url, pageIndex: args.pageIndex },
    })),
    browserTool("browser_navigate_back", "Navigate back.", {
      sessionId: sessionIdSchema,
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.back",
      input: { pageIndex: args.pageIndex },
    })),
    browserTool("browser_reload", "Reload the selected tab.", {
      sessionId: sessionIdSchema,
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.reload",
      input: { pageIndex: args.pageIndex },
    })),
    browserTool("browser_snapshot", "Return bounded visible page text.", {
      sessionId: sessionIdSchema,
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.snapshot",
      input: { pageIndex: args.pageIndex },
    })),
    browserTool("browser_screenshot", "Capture a PNG screenshot.", {
      sessionId: sessionIdSchema,
      pageIndex: pageIndexSchema,
    }, async (args, env) => {
      const image = await callSession(env, String(args.sessionId), "operation", {
        operation: "page.screenshot",
        input: { pageIndex: args.pageIndex },
      });
      return {
        content: [
          { type: "image", data: image.data, mimeType: image.mimeType },
          { type: "text", text: "Browser screenshot captured." },
        ],
      };
    }),
    browserTool("browser_click", "Click a CSS selector.", {
      sessionId: sessionIdSchema,
      selector: { type: "string", minLength: 1, maxLength: 1000 },
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.click",
      input: { selector: args.selector, pageIndex: args.pageIndex },
    })),
    browserTool("browser_type", "Fill a CSS selector with text.", {
      sessionId: sessionIdSchema,
      selector: { type: "string", maxLength: 1000 },
      text: { type: "string", maxLength: 10000 },
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.type",
      input: { selector: args.selector, text: args.text, pageIndex: args.pageIndex },
    })),
    browserTool("browser_press_key", "Press a keyboard key.", {
      sessionId: sessionIdSchema,
      key: { type: "string", maxLength: 32 },
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.press",
      input: { key: args.key, pageIndex: args.pageIndex },
    })),
    browserTool("browser_select_option", "Select an option.", {
      sessionId: sessionIdSchema,
      selector: { type: "string", maxLength: 1000 },
      value: { type: "string", maxLength: 1000 },
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.selectOption",
      input: { selector: args.selector, value: args.value, pageIndex: args.pageIndex },
    })),
    browserTool("browser_wait_for", "Wait for selector or text.", {
      sessionId: sessionIdSchema,
      selector: { type: "string", maxLength: 1000 },
      text: { type: "string", maxLength: 1000 },
      timeoutMs: { type: "integer", minimum: 100, maximum: 10000 },
      pageIndex: pageIndexSchema,
    }, (args, env) => callSession(env, String(args.sessionId), "operation", {
      operation: "page.waitFor",
      input: {
        selector: args.selector,
        text: args.text,
        timeoutMs: args.timeoutMs,
        pageIndex: args.pageIndex,
      },
    })),
  ],
};
