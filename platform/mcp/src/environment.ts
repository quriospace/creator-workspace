import type { BrowserWorker } from "@cloudflare/playwright";
import type { RuntimeEnvironment } from "../../runtime/contracts.js";
type DurableStub={fetch(request:Request):Promise<Response>};
type DurableNamespace={getByName(name:string):DurableStub};
export interface McpEnvironment extends RuntimeEnvironment {
 BROWSER: BrowserWorker;
 BROWSER_SESSION_DO: DurableNamespace;
 BROWSER_SESSION_DIRECTORY: DurableNamespace;
 MCP_ENABLED?: string; MCP_BROWSER_ENABLED?: string; MCP_AUTH_MODE?: string; MCP_BEARER_TOKEN?: string;
 MCP_ACCESS_TEAM_DOMAIN?: string; MCP_ACCESS_POLICY_AUD?: string; MCP_ACCESS_ALLOWED_EMAIL?: string;
}
