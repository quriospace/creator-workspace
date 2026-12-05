import type {ApiRoute,CapabilityModule,CapabilityServices,CapabilityServiceContext,ProjectCatalogueEntry,ProjectModule} from "./contracts.js";
import {normalizeApiPath} from "./paths.js";
const idPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const allowedMethods=new Set(["GET","POST","PUT","PATCH","DELETE"]);
function validateRoutes(owner:string,routes:ApiRoute[]=[]){
  const seen=new Set<string>();
  for(const route of routes){
    const method=route.method.toUpperCase();
    if(!allowedMethods.has(method))throw new Error("Unsupported API method in "+owner+": "+route.method);
    const key=method+" "+normalizeApiPath(route.path);
    if(owner.startsWith("project ")&&key==="GET /health")throw new Error("GET /health is reserved by the platform runtime.");
    if(seen.has(key))throw new Error("Duplicate API route in "+owner+": "+key);
    seen.add(key);
  }
}
function dependencyOrder(modules:CapabilityModule[]){
  const byId=new Map<string,CapabilityModule>();
  for(const module of modules){
    if(module.kind!=="capability"||!idPattern.test(module.id)||byId.has(module.id))throw new Error("Invalid or duplicate capability module: "+module.id);
    if(new Set(module.dependencies??[]).size!==(module.dependencies??[]).length)throw new Error("Duplicate capability dependency: "+module.id);
    validateRoutes("capability "+module.id,module.routes??[]);byId.set(module.id,module);
  }
  const visiting=new Set<string>(),visited=new Set<string>(),ordered:CapabilityModule[]=[];
  function visit(id:string){
    const module=byId.get(id);if(!module)throw new Error("Missing capability dependency: "+id);
    if(visiting.has(id))throw new Error("Capability dependency cycle includes: "+id);
    if(visited.has(id))return;visiting.add(id);
    for(const dep of module.dependencies??[])visit(dep);
    visiting.delete(id);visited.add(id);ordered.push(module);
  }
  for(const module of modules)visit(module.id);
  return ordered;
}
function closureFor(requested:string[],byId:Map<string,CapabilityModule>){
  const found=new Set<string>();if(new Set(requested).size!==requested.length)throw new Error("Duplicate project capability dependency.");
  function visit(id:string){
    if(found.has(id))return;const module=byId.get(id);
    if(!module)throw new Error("Project requests an unknown server capability: "+id);
    found.add(id);for(const dep of module.dependencies??[])visit(dep);
  }
  for(const id of requested)visit(id);return [...found];
}
export type RuntimeComposition={orderedCapabilities:CapabilityModule[];activeIds:Set<string>;capabilityServices:Map<string,CapabilityServices>;projectServices:Map<string,CapabilityServices>};
export async function composeRuntime(modules:{capabilityModules:CapabilityModule[];projectModules:ProjectModule[]},env:unknown,buildType:"preview"|"production",projects:readonly ProjectCatalogueEntry[]):Promise<RuntimeComposition>{
  const ordered=dependencyOrder(modules.capabilityModules),byId=new Map(ordered.map(m=>[m.id,m])),projectIds=new Set<string>();
  for(const project of modules.projectModules){
    if((project.kind&&project.kind!=="project")||!idPattern.test(project.id)||projectIds.has(project.id))throw new Error("Invalid or duplicate project module: "+project.id);
    validateRoutes("project "+project.id,project.routes??[]);projectIds.add(project.id);
  }
  const activeIds=new Set<string>();
  for(const project of modules.projectModules)for(const id of closureFor(project.capabilities??[],byId))activeIds.add(id);
  const services:Record<string,unknown>={};
  for(const module of ordered){
    if(!activeIds.has(module.id))continue;
    const deps=Object.fromEntries((module.dependencies??[]).map(id=>[id,services[id]]));
    const serviceContext:CapabilityServiceContext={env,capabilities:deps,buildType,projects};
    services[module.id]=module.createServices?await module.createServices(serviceContext):{};
  }
  const capabilityServices=new Map<string,CapabilityServices>();
  for(const module of ordered){
    if(!activeIds.has(module.id))continue;
    const available=Object.fromEntries((module.dependencies??[]).map(id=>[id,services[id]]));
    available[module.id]=services[module.id];capabilityServices.set(module.id,available);
  }
  const projectServices=new Map<string,CapabilityServices>();
  for(const project of modules.projectModules){
    const available:Record<string,unknown>={};for(const id of closureFor(project.capabilities??[],byId))available[id]=services[id];
    projectServices.set(project.id,available);
  }
  return{orderedCapabilities:ordered,activeIds,capabilityServices,projectServices};
}
