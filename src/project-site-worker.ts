import {createApiHandler} from "../platform/runtime/router.js";
import {createTurnstileGate} from "../platform/runtime/turnstile.js";
import {buildType,capabilityModules,projectCatalog,projectModules} from "../_output/source/generated/runtime-registry.js";
import type {RuntimeEnvironment} from "../platform/runtime/contracts.js";
const api=createApiHandler({capabilityModules,projectModules},buildType,projectCatalog);
const turnstile=createTurnstileGate(projectCatalog);
export default{async fetch(request:Request,env:RuntimeEnvironment,ctx:ExecutionContext):Promise<Response>{
  const securityResponse=await turnstile(request,env);
  if(securityResponse)return securityResponse;
  const url=new URL(request.url);
  if(url.pathname.startsWith("/api/"))return api(request,env,ctx);
  return env.ASSETS.fetch(request);
}};
