import {createApiHandler} from "../platform/runtime/router.js";
import {handleBrowserApiRequest,handleMcpRequest} from "../platform/mcp/src/index.js";
export { WorkspaceMCP, BrowserSessionDO, BrowserSessionDirectoryDO } from "../platform/mcp/src/index.js";
import {buildType,capabilityModules,projectCatalog,projectModules} from "./generated/runtime-registry.js";
import type {RuntimeEnvironment} from "../platform/runtime/contracts.js";
import type {McpEnvironment} from "../platform/mcp/src/environment.js";
const api=createApiHandler({capabilityModules,projectModules},buildType,projectCatalog);
export default {
 async fetch(request:Request,env:RuntimeEnvironment,ctx:ExecutionContext):Promise<Response>{
  const url=new URL(request.url);
  if(url.pathname==="/mcp")return handleMcpRequest(request,env as McpEnvironment,ctx);
  if(url.pathname.startsWith("/api/v1/"))return handleBrowserApiRequest(request,env as McpEnvironment);
  if(url.pathname.startsWith("/api/"))return api(request,env,ctx);
  return env.ASSETS.fetch(request);
 }
};
