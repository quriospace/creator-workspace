import {createApiHandler} from "../platform/runtime/router.js";
import {createTurnstileGate} from "../platform/runtime/turnstile.js";
import {buildType,capabilityModules,projectCatalog,projectModules} from "./generated/project-runtime-registry.js";
import type {RuntimeEnvironment} from "../platform/runtime/contracts.js";
const api=createApiHandler({capabilityModules,projectModules},buildType,projectCatalog);
const currentProjectId=projectModules[0]?.id;
const turnstile=createTurnstileGate(projectCatalog.filter(project=>project.id===currentProjectId));
export default{async fetch(request:Request,env:RuntimeEnvironment,ctx:ExecutionContext):Promise<Response>{
  const url=new URL(request.url);
  const projectPath=url.pathname.match(/^\/projects\/([a-z0-9]+(?:-[a-z0-9]+)*)(\/.*)?$/);
  if(projectPath&&url.hostname.endsWith(".workers.dev")){
    const target=projectCatalog.find(project=>project.id===projectPath[1]);
    if(target){
      const labels=url.hostname.split(".");
      const workerLabel=labels[0];
      const suffix=labels.slice(1).join(".");
      const currentWorkerName="creator-"+currentProjectId;
      const previewPrefix=workerLabel.endsWith(currentWorkerName)?workerLabel.slice(0,-currentWorkerName.length):"";
      const destination=new URL(request.url);
      destination.hostname=previewPrefix+"creator-"+target.id+"."+suffix;
      destination.pathname=projectPath[2]||"/";
      return Response.redirect(destination,302);
    }
  }
  const securityResponse=await turnstile(request,env);
  if(securityResponse)return securityResponse;
  if(url.pathname.startsWith("/api/"))return api(request,env,ctx);
  return env.ASSETS.fetch(request);
}};
