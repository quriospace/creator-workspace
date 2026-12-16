import {createApiHandler} from "../platform/runtime/router.js";
import {createTurnstileGate} from "../platform/runtime/turnstile.js";
import {buildType,capabilityModules,projectCatalog,projectModules} from "../_output/source/generated/project-runtime-registry.js";
import type {RuntimeEnvironment} from "../platform/runtime/contracts.js";
const api=createApiHandler({capabilityModules,projectModules},buildType,projectCatalog);
const currentProjectId=projectModules[0]?.id;
const turnstile=createTurnstileGate(projectCatalog.filter(project=>project.id===currentProjectId));
export default{async fetch(request:Request,env:RuntimeEnvironment,ctx:ExecutionContext):Promise<Response>{
  const url=new URL(request.url);
  const target=projectCatalog.find(project=>{
    const route=project.path;
    if(!route||route==="/")return false;
    const base=route.endsWith("/")?route.slice(0,-1):route;
    return url.pathname===base||url.pathname.startsWith(route);
  });
  if(target&&url.hostname.endsWith(".workers.dev")){
    const route=target.path.endsWith("/")?target.path.slice(0,-1):target.path;
    const remainder=url.pathname===route?"/":url.pathname.slice(route.length)||"/";
    const labels=url.hostname.split(".");
    const workerLabel=labels[0],suffix=labels.slice(1).join(".");
    const currentWorkerName="creator-"+currentProjectId;
    const previewPrefix=workerLabel.endsWith(currentWorkerName)?workerLabel.slice(0,-currentWorkerName.length):"";
    const destination=new URL(request.url);
    destination.hostname=previewPrefix+"creator-"+target.id+"."+suffix;
    destination.pathname=remainder;
    return Response.redirect(destination,302);
  }
  const securityResponse=await turnstile(request,env);
  if(securityResponse)return securityResponse;
  if(url.pathname.startsWith("/api/"))return api(request,env,ctx);
  return env.ASSETS.fetch(request);
}};
