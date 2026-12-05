import type { McpEnvironment } from "./environment.js";
import { isValidSessionId } from "./validation.js";
export type SessionOperation = "tabs.list" | "tabs.open" | "tabs.select" | "tabs.close" | "page.navigate" | "page.back" | "page.reload" | "page.snapshot" | "page.screenshot" | "page.click" | "page.type" | "page.press" | "page.selectOption" | "page.waitFor";
export function mcpText(value: unknown) { return { content: [{ type: "text" as const, text: JSON.stringify(value) }] }; }
export async function createSession(environment: McpEnvironment): Promise<any> {
 const directory=environment.BROWSER_SESSION_DIRECTORY.getByName("browser-session-directory");
 const response=await directory.fetch(new Request("https://browser-session-directory.internal/internal/create",{method:"POST"}));
 const result=await response.json() as any;
 if(!response.ok)throw new Error(result?.error?.message??"Unable to create browser session.");
 return result;
}
export async function callSession(environment:McpEnvironment,sessionId:string,action:"status"|"close"|"reset"|"operation",payload?:{operation:SessionOperation;input?:Record<string,unknown>}):Promise<any>{
 if(!isValidSessionId(sessionId))throw new Error("Invalid browser session ID.");
 const stub=environment.BROWSER_SESSION_DO.getByName(sessionId);
 const response=await stub.fetch(new Request("https://browser-session.internal/internal/"+action,{method:action==="status"?"GET":"POST",headers:payload?{"content-type":"application/json"}:undefined,body:payload?JSON.stringify(payload):undefined}));
 const result=await response.json() as any;
 if(!response.ok)throw new Error(result?.error?.message??"Browser session request failed.");
 return result;
}
