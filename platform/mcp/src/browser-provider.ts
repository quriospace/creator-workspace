import type { ProjectModule, BrowserBootstrap } from "../../runtime/contracts.js";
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

const requiredArguments: Record<string, string[]> = {
  browser_session_status: ["sessionId"],
  browser_session_reset: ["sessionId"],
  browser_session_close: ["sessionId"],
  browser_tabs_list: ["sessionId"],
  browser_tab_open: ["sessionId"],
  browser_tab_select: ["sessionId", "pageIndex"],
  browser_tab_close: ["sessionId", "pageIndex"],
  browser_navigate: ["sessionId", "url"],
  browser_navigate_back: ["sessionId"],
  browser_reload: ["sessionId"],
  browser_snapshot: ["sessionId"],
  browser_screenshot: ["sessionId"],
  browser_click: ["sessionId", "selector"],
  browser_type: ["sessionId", "selector", "text"],
  browser_press_key: ["sessionId", "key"],
  browser_select_option: ["sessionId", "selector", "value"],
  browser_wait_for: ["sessionId"],
};

function objectSchema(properties: Record<string, RuntimeJsonSchemaProperty>, required: string[]) {
  return {
    type: "object" as const,
    properties,
    required,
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
    inputSchema: objectSchema(properties, requiredArguments[name] ?? []),
    execute: (args, context) => execute(args, context.env as McpEnvironment),
  };
}

function bootstrapEntries(projects: readonly ProjectModule[]) { return projects.flatMap(project => (project.browserBootstraps ?? []).map(bootstrap => ({ projectId: project.id, bootstrap }))); }
function bootstrapInput(value: unknown, bootstrap: BrowserBootstrap): Record<string, unknown> {
 if (value === undefined) value = {};
 if (!value || typeof value !== "object" || Array.isArray(value) || JSON.stringify(value).length > 16384) throw new Error("bootstrapInput must be a JSON object no larger than 16 KiB.");
 const input=value as Record<string,unknown>, schema=bootstrap.inputSchema, properties=schema.properties ?? {};
 for (const key of schema.required ?? []) if (!(key in input)) throw new Error("Missing required bootstrap input: "+key);
 if (schema.additionalProperties === false) for (const key of Object.keys(input)) if (!(key in properties)) throw new Error("Unexpected bootstrap input: "+key);
 for (const [key,rule] of Object.entries(properties)) {
  const item=input[key]; if (item === undefined) continue;
  const valid=rule.type==="string"?typeof item==="string"&&item.length>=(rule.minLength??0)&&item.length<=(rule.maxLength??Number.MAX_SAFE_INTEGER)&&(!rule.enum||rule.enum.includes(item)):
   rule.type==="integer"?typeof item==="number"&&Number.isInteger(item)&&item>=(rule.minimum??-Number.MAX_SAFE_INTEGER)&&item<=(rule.maximum??Number.MAX_SAFE_INTEGER):
   rule.type==="number"?typeof item==="number"&&Number.isFinite(item):rule.type==="boolean"?typeof item==="boolean":
   rule.type==="object"?!!item&&typeof item==="object"&&!Array.isArray(item):rule.type==="array"?Array.isArray(item):false;
  if (!valid) throw new Error("Invalid bootstrap input: "+key);
 }
 return input;
}
async function runBootstrap(env: McpEnvironment, sessionId: string, projectId: string, bootstrap: BrowserBootstrap, input: Record<string, unknown>) {
 const op=(operation:string,payload:Record<string,unknown>={})=>callSession(env,sessionId,"operation",{operation:operation as any,input:payload});
 return bootstrap.run(input,{projectId,browser:{navigate:url=>op("page.navigate",{url}),click:selector=>op("page.click",{selector}),fill:(selector,value)=>op("page.type",{selector,text:value}),press:key=>op("page.press",{key}),waitFor:options=>op("page.waitFor",options),snapshot:()=>op("page.snapshot")}});
}
export function createBrowserToolProvider(projects: readonly ProjectModule[]): RuntimeToolProvider {
 const available=bootstrapEntries(projects);
 const create=async(args:Record<string,unknown>,env:McpEnvironment)=>{
  const hasProject=args.projectId!==undefined,hasBootstrap=args.bootstrapId!==undefined;
  if(hasProject!==hasBootstrap)throw new Error("projectId and bootstrapId must be supplied together.");
  const selected=hasProject?available.find(x=>x.projectId===args.projectId&&x.bootstrap.id===args.bootstrapId):undefined;
  if(hasProject&&!selected)throw new Error("Unknown browser bootstrap.");
  const input=selected?bootstrapInput(args.bootstrapInput,selected.bootstrap):{};
  return createSession(env,selected?async sessionId=>{try{await runBootstrap(env,sessionId,selected.projectId,selected.bootstrap,input);}catch(error){try{await callSession(env,sessionId,"close");}catch{}throw new Error("Bootstrap failed; the new browser session was closed: "+(error instanceof Error?error.message:"unknown error"));}}:undefined);
 };
 return { id:"browser", tools:[
 browserTool("browser_bootstraps_list","Discover project-owned browser session bootstrap scripts.",{},async()=>available.map(x=>({projectId:x.projectId,id:x.bootstrap.id,name:x.bootstrap.name,description:x.bootstrap.description,inputSchema:x.bootstrap.inputSchema}))),
 browserTool("browser_session_create","Create a durable browser session and optionally run a project bootstrap.",{projectId:{type:"string",maxLength:100},bootstrapId:{type:"string",maxLength:100},bootstrapInput:{type:"object",additionalProperties:true}},create),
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
  ]};
}
