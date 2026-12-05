import {test} from "node:test";
import assert from "node:assert/strict";
import {createApiHandler} from "../platform/runtime/router.js";
import type {CapabilityModule,ProjectModule,ProjectCatalogueEntry} from "../platform/runtime/contracts.js";
const projects:ProjectCatalogueEntry[]=[{id:"demo",title:"Demo",summary:"Test",category:"test",version:"1.0.0",path:"/projects/demo/"}];
const clock:CapabilityModule={kind:"capability",id:"clock",createServices:()=>({now:()=>"2030-01-02T03:04:05Z"}),routes:[{method:"GET",path:"/",handler:({capabilities})=>Response.json({now:(capabilities.clock as {now:()=>string}).now()})}]};
const greeting:CapabilityModule={kind:"capability",id:"greeting",dependencies:["clock"],createServices:({capabilities})=>({greet:()=>(capabilities.clock as {now:()=>string}).now()}),routes:[{method:"GET",path:"/",handler:({capabilities,buildType})=>Response.json({capability:"greeting",time:(capabilities.clock as {now:()=>string}).now(),buildType})}]};
const demo:ProjectModule={kind:"project",id:"demo",capabilities:["greeting"],routes:[{method:"GET",path:"/status",handler:({capabilities,buildType,projects})=>Response.json({project:"demo",time:(capabilities.greeting as {greet:()=>string}).greet(),buildType,projects})}]};
const empty:ProjectModule={kind:"project",id:"empty",capabilities:[],routes:[]},ctx={waitUntil:(_:Promise<unknown>)=>{}};
test("API namespaces compose and expose explicit build context",async()=>{const api=createApiHandler({capabilityModules:[clock,greeting],projectModules:[demo,empty]},"preview",projects);assert.deepEqual(await(await api(new Request("https://x/api/platform/health"),{},ctx)).json(),{ok:true,runtime:"creator-workspace",buildType:"preview"});assert.deepEqual(await(await api(new Request("https://x/api/capabilities/greeting"),{},ctx)).json(),{capability:"greeting",time:"2030-01-02T03:04:05Z",buildType:"preview"});assert.deepEqual(await(await api(new Request("https://x/api/projects/demo/status"),{},ctx)).json(),{project:"demo",time:"2030-01-02T03:04:05Z",buildType:"preview",projects});});
test("capabilities are opt-in",async()=>{const api=createApiHandler({capabilityModules:[clock,greeting],projectModules:[empty]},"production",[]);assert.equal((await api(new Request("https://x/api/capabilities/greeting"),{},ctx)).status,404);});
test("unknown route and method are distinct",async()=>{const api=createApiHandler({capabilityModules:[clock,greeting],projectModules:[demo]},"preview",projects);assert.equal((await api(new Request("https://x/api/projects/demo/nope"),{},ctx)).status,404);assert.equal((await api(new Request("https://x/api/projects/demo/status",{method:"POST"}),{},ctx)).status,405);});
test("runtime dependency cycles fail closed",async()=>{const a:CapabilityModule={kind:"capability",id:"a",dependencies:["b"]},b:CapabilityModule={kind:"capability",id:"b",dependencies:["a"]};const api=createApiHandler({capabilityModules:[a,b],projectModules:[{...empty,capabilities:["a"]}]},"preview",[]);assert.equal((await api(new Request("https://x/api/projects/empty/health"),{},ctx)).status,500);});
test("project health route is reserved",async()=>{const invalid:ProjectModule={kind:"project",id:"invalid",capabilities:[],routes:[{method:"GET",path:"/health",handler:()=>Response.json({})}]};const api=createApiHandler({capabilityModules:[],projectModules:[invalid]},"preview",[]);assert.equal((await api(new Request("https://x/api/projects/invalid/health"),{},ctx)).status,500);});

test("runtime services initialize once per handler isolate without request-scoped state",async()=>{
  let initialized=0;
  const isolated:CapabilityModule={kind:"capability",id:"isolated",createServices:context=>{
    initialized++;assert.equal("request" in context,false);assert.equal("executionContext" in context,false);return{value:"shared"};
  },routes:[{method:"GET",path:"/state",handler:({request,capabilities})=>Response.json({value:(capabilities.isolated as {value:string}).value,requestId:request.headers.get("x-request-id")})}]};
  const api=createApiHandler({capabilityModules:[isolated],projectModules:[{kind:"project",id:"demo",capabilities:["isolated"],routes:[]}]}, "preview", projects);
  const env={binding:"isolate"};
  const first=await api(new Request("https://x/api/capabilities/isolated/state",{headers:{"x-request-id":"one"}}),env,ctx);
  const second=await api(new Request("https://x/api/capabilities/isolated/state",{headers:{"x-request-id":"two"}}),env,ctx);
  assert.deepEqual(await first.json(),{value:"shared",requestId:"one"});assert.deepEqual(await second.json(),{value:"shared",requestId:"two"});assert.equal(initialized,1);
});
test("API paths canonicalize repeated separators, trailing slashes and encoded segments",async()=>{
  const api=createApiHandler({capabilityModules:[clock,greeting],projectModules:[demo]},"preview",projects);
  for(const url of ["https://x/api//projects//%64emo/status///","https://x/api/projects/demo/status/"]){
    const response=await api(new Request(url),{},ctx);assert.equal(response.status,200,url);
  }
});
test("encoded path separators are rejected instead of changing route boundaries",async()=>{
  const api=createApiHandler({capabilityModules:[clock,greeting],projectModules:[demo]},"preview",projects);
  assert.equal((await api(new Request("https://x/api/projects/demo/status%2Fadmin"),{},ctx)).status,400);
});

