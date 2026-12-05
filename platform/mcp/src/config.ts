export interface McpRuntimeEnvironment { MCP_ENABLED?: string; MCP_BROWSER_ENABLED?: string; MCP_AUTH_MODE?: string; }
export interface McpRuntimeConfig { enabled: boolean; browserEnabled: boolean; authMode: "none" | "bearer" | "access"; }
export type McpRuntimeConfigResult = { ok: true; config: McpRuntimeConfig } | { ok: false; reason: string };
export function resolveMcpRuntimeConfig(environment: McpRuntimeEnvironment): McpRuntimeConfigResult {
 const enabled=(environment.MCP_ENABLED??"false").trim().toLowerCase(), browser=(environment.MCP_BROWSER_ENABLED??"false").trim().toLowerCase(), auth=(environment.MCP_AUTH_MODE??"bearer").trim().toLowerCase();
 if(!["true","false"].includes(enabled))return {ok:false,reason:"MCP_ENABLED must be true or false."};
 if(!["true","false"].includes(browser))return {ok:false,reason:"MCP_BROWSER_ENABLED must be true or false."};
 if(!["none","bearer","access"].includes(auth))return {ok:false,reason:"MCP_AUTH_MODE must be none, bearer or access."};
 if(browser==="true"&&enabled!=="true")return {ok:false,reason:"Browser tools cannot be enabled while MCP is disabled."};
 return {ok:true,config:{enabled:enabled==="true",browserEnabled:browser==="true",authMode:auth as McpRuntimeConfig["authMode"]}};
}
