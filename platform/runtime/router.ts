import {composeRuntime} from "./compose.js";
import type {ApiContext,ApiRoute,CapabilityModule,ProjectModule,RuntimeExecutionContext} from "./contracts.js";
function json(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});}
function normalize(value:string){if(!value.startsWith("/")||value.startsWith("//")||value.includes("?")||value.includes("#")||value.includes(".."))throw new Error("Invalid API route path.");return value==="/"?"":value.replace(/\/$/,"");}
function findRoute(routes:ApiRoute[],pathname:string,method:string){const matches=routes.filter(r=>normalize(r.path)===pathname);return {route:matches.find(r=>r.method.toUpperCase()===method),pathExists:matches.length>0};}
export function createApiHandler(registry:{capabilityModules:CapabilityModule[];projectModules:ProjectModule[]}){
 return async(request:Request,env:unknown,executionContext:RuntimeExecutionContext):Promise<Response>=>{
  const url=new URL(request.url);if(!url.pathname.startsWith("/api/"))return json({error:"Not found"},404);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{allow:"GET, POST, PUT, PATCH, DELETE, OPTIONS"}});
  try{
   const composition=await composeRuntime(registry,env,request,executionContext);
   if(url.pathname==="/api/platform/health")return json({ok:true,runtime:"creator-workspace"});
   const parts=url.pathname.split("/").filter(Boolean),namespace=parts[1],id=parts[2];
   if(!id||!["capabilities","projects"].includes(namespace))return json({error:"Not found"},404);
   const suffix="/"+parts.slice(3).join("/"),pathname=suffix==="/"?"":suffix,method=request.method.toUpperCase();
   if(namespace==="capabilities"){
    if(!composition.activeIds.has(id))return json({error:"Capability is not enabled"},404);
    const module=composition.orderedCapabilities.find(m=>m.id===id);if(!module)return json({error:"Not found"},404);
    const match=findRoute(module.routes??[],pathname,method);if(!match.route)return json({error:match.pathExists?"Method not allowed":"Not found"},match.pathExists?405:404);
    const context:ApiContext={request,env,executionContext,capabilities:composition.capabilityContexts.get(id)?.capabilities??{}};
    return await match.route.handler(context);
   }
   const project=registry.projectModules.find(m=>m.id===id);if(!project)return json({error:"Not found"},404);
   if(method==="GET"&&pathname==="/health")return json({ok:true,project:id,capabilities:project.capabilities??[]});
   const match=findRoute(project.routes??[],pathname,method);if(!match.route)return json({error:match.pathExists?"Method not allowed":"Not found"},match.pathExists?405:404);
   const context=composition.projectContexts.get(id);if(!context)return json({error:"Not found"},404);return await match.route.handler(context);
  }catch(error){console.error("Creator Workspace API request failed:",error instanceof Error?error.message:"unknown error");return json({error:"Internal server error"},500);}
 };
}
