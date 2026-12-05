import {composeRuntime} from "./compose.js";
import {normalizeApiPath} from "./paths.js";
import type {ApiContext,ApiRoute,CapabilityModule,ProjectCatalogueEntry,ProjectModule,RuntimeExecutionContext} from "./contracts.js";
function json(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});}
function findRoute(routes:ApiRoute[],pathname:string,method:string){
  const matches=routes.filter(route=>normalizeApiPath(route.path)===pathname);
  return{route:matches.find(route=>route.method.toUpperCase()===method),pathExists:matches.length>0};
}
export function createApiHandler(registry:{capabilityModules:CapabilityModule[];projectModules:ProjectModule[]},buildType:"preview"|"production",projects:readonly ProjectCatalogueEntry[]){
  let compositionPromise:ReturnType<typeof composeRuntime>|undefined;
  return async(request:Request,env:unknown,executionContext:RuntimeExecutionContext):Promise<Response>=>{
    const url=new URL(request.url);let segments:string[];
    try{const canonical=normalizeApiPath(url.pathname);segments=canonical?canonical.slice(1).split("/") : [];}
    catch(error){return json({error:error instanceof Error?error.message:"Invalid API path"},400);}
    if(segments[0]!=="api")return json({error:"Not found"},404);
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{allow:"GET, POST, PUT, PATCH, DELETE, OPTIONS"}});
    try{
      compositionPromise??=composeRuntime(registry,env,buildType,projects);
      let composition:Awaited<ReturnType<typeof composeRuntime>>;
      try{composition=await compositionPromise;}catch(error){compositionPromise=undefined;throw error;}
      if(segments.length===3&&segments[1]==="platform"&&segments[2]==="health")return json({ok:true,runtime:"creator-workspace",buildType});
      const namespace=segments[1],id=segments[2];
      if(!id||!(namespace==="capabilities"||namespace==="projects"))return json({error:"Not found"},404);
      const pathname=normalizeApiPath("/"+segments.slice(3).join("/")),method=request.method.toUpperCase();
      if(namespace==="capabilities"){
        if(!composition.activeIds.has(id))return json({error:"Capability is not enabled"},404);
        const module=composition.orderedCapabilities.find(item=>item.id===id);if(!module)return json({error:"Not found"},404);
        const match=findRoute(module.routes??[],pathname,method);
        if(!match.route)return json({error:match.pathExists?"Method not allowed":"Not found"},match.pathExists?405:404);
        const context:ApiContext={request,env,executionContext,capabilities:composition.capabilityServices.get(id)??{},buildType,projects};
        return await match.route.handler(context);
      }
      const project=registry.projectModules.find(item=>item.id===id);if(!project)return json({error:"Not found"},404);
      if(method==="GET"&&pathname==="/health")return json({ok:true,project:id,capabilities:project.capabilities??[],buildType});
      const match=findRoute(project.routes??[],pathname,method);
      if(!match.route)return json({error:match.pathExists?"Method not allowed":"Not found"},match.pathExists?405:404);
      const context:ApiContext={request,env,executionContext,capabilities:composition.projectServices.get(id)??{},buildType,projects};
      return await match.route.handler(context);
    }catch(error){console.error("Creator Workspace API request failed:",error instanceof Error?error.message:"unknown error");return json({error:"Internal server error"},500);}
  };
}
