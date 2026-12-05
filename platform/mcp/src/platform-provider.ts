import type { McpToolProvider } from "./contracts.js";
export const platformToolProvider:McpToolProvider={
 id:"platform",
 register(server,context){
  server.tool("workspace_health","Read workspace runtime health and build type.",{},async()=>({content:[{type:"text",text:JSON.stringify({ok:true,runtime:"creator-workspace",buildType:context.buildType})}]}));
  server.tool("list_projects","List projects selected in this workspace deployment.",{},async()=>({content:[{type:"text",text:JSON.stringify(context.projects)}]}));
 }
};
