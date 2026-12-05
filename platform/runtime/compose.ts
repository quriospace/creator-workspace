import type {ApiContext,ApiRoute,CapabilityModule,RuntimeExecutionContext} from "./contracts.js";
const idPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const allowedMethods=new Set(["GET","POST","PUT","PATCH","DELETE"]);
function validateRoutes(owner:string,routes:ApiRoute[]=[]){
 const seen=new Set<string>();
 for(const route of routes){
  const method=route.method.toUpperCase();
  if(!allowedMethods.has(method)) throw new Error("Unsupported API method in "+owner+": "+route.method);
  if(!route.path.startsWith("/")||route.path.startsWith("//")||route.path.includes("..")||route.path.includes("?")||route.path.includes("#")) throw new Error("Invalid API route path in "+owner+": "+route.path);
  const key=method+" "+(route.path==="/"?"":route.path.replace(/\/$/,""));
  if(owner.startsWith("project ")&&key==="GET /health") throw new Error("GET /health is reserved by the platform runtime.");
  if(seen.has(key)) throw new Error("Duplicate API route in "+owner+": "+key);
  seen.add(key);
 }
}
function dependencyOrder(modules:CapabilityModule[]){
 const byId=new Map<string,CapabilityModule>();
 for(const module of modules){
  if(module.kind!=="capability"||!idPattern.test(module.id)||byId.has(module.id)) throw new Error("Invalid or duplicate capability module: "+module.id);
  if(new Set(module.dependencies??[]).size!==(module.dependencies??[]).length) throw new Error("Duplicate capability dependency: "+module.id);
  validateRoutes("capability "+module.id,module.routes??[]); byId.set(module.id,module);
 }
 const visiting=new Set<string>(),visited=new Set<string>(),ordered:CapabilityModule[]=[];
 function visit(id:string){const module=byId.get(id);if(!module)throw new Error("Missing capability dependency: "+id);if(visiting.has(id))throw new Error("Capability dependency cycle includes: "+id);if(visited.has(id))return;visiting.add(id);for(const dep of module.dependencies??[])visit(dep);visiting.delete(id);visited.add(id);ordered.push(module);}
 for(const module of modules)visit(module.id);
 return ordered;
}
function closureFor(requested:string[],byId:Map<string,CapabilityModule>){
 const found=new Set<string>();if(new Set(requested).size!==requested.length)throw new Error("Duplicate project capability dependency.");
 function visit(id:string){if(found.has(id))return;const module=byId.get(id);if(!module)throw new Error("Project requests an unknown server capability: "+id);found.add(id);for(const dep of module.dependencies??[])visit(dep);}
 for(const id of requested)visit(id);return [...found];
}
export async function composeRuntime(modules:{capabilityModules:CapabilityModule[];projectModules:{kind?:string;id:string;capabilities?:string[];routes?:ApiRoute[]}[]},env:unknown,request:Request,executionContext:RuntimeExecutionContext){
 const ordered=dependencyOrder(modules.capabilityModules),byId=new Map(ordered.map(m=>[m.id,m])),projectIds=new Set<string>();
 for(const project of modules.projectModules){if((project.kind&&project.kind!=="project")||!idPattern.test(project.id)||projectIds.has(project.id))throw new Error("Invalid or duplicate project module: "+project.id);validateRoutes("project "+project.id,project.routes??[]);projectIds.add(project.id);}
 const activeIds=new Set<string>();for(const project of modules.projectModules)for(const id of closureFor(project.capabilities??[],byId))activeIds.add(id);
 const services:Record<string,unknown>={},baseContext:ApiContext={request,env,executionContext,capabilities:services};
 for(const module of ordered){if(!activeIds.has(module.id))continue;const deps=Object.fromEntries((module.dependencies??[]).map(id=>[id,services[id]]));services[module.id]=module.createServices?await module.createServices({...baseContext,capabilities:deps}):{};}
 const capabilityContexts=new Map<string,ApiContext>();
 for(const module of ordered){if(!activeIds.has(module.id))continue;const available=Object.fromEntries((module.dependencies??[]).map(id=>[id,services[id]]));available[module.id]=services[module.id];capabilityContexts.set(module.id,{...baseContext,capabilities:available});}
 const projectContexts=new Map<string,ApiContext>();
 for(const project of modules.projectModules){const ids=closureFor(project.capabilities??[],byId),available:Record<string,unknown>={};for(const id of ids)available[id]=services[id];projectContexts.set(project.id,{...baseContext,capabilities:available});}
 return {orderedCapabilities:ordered,activeIds,capabilityContexts,projectContexts};
}
