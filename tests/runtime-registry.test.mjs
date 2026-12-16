import assert from "node:assert/strict";
import test from "node:test";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {generateRegistry} from "../scripts/generate-runtime-registry.mjs";
function fixture(){
 const root=mkdtempSync(path.join(os.tmpdir(),"kit-registry-"));
 const put=(relative,value)=>{const file=path.join(root,relative);mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file,typeof value==="string"?value:JSON.stringify(value));};
 put("_output/compiled/projects/demo/project.json",{schema_version:1,id:"demo",capabilities:[{id:"feature",version:"1.0.0",tag:"capability/feature/v1.0.0"}],server_entry:"server/index.ts"});
 put("_output/compiled/projects/demo/server.js","export const project = { kind: 'project', id: 'demo', routes: [] };");
 put("_output/compiled/projects/static/project.json",{schema_version:1,id:"static",capabilities:[]});
 for(const [id,dependencies] of [["base",[]],["feature",[{id:"base",version:"1.0.0",tag:"capability/base/v1.0.0"}]]]){
  put("_output/compiled/capabilities/"+id+"/capability.json",{schema_version:1,id,version:"1.0.0",summary:id,dependencies,server_entry:"server/index.ts"});
  put("_output/compiled/capabilities/"+id+"/server.js","export const capability = { kind: 'capability', id: '"+id+"' };");
 }
 return root;
}
const options=root=>({root,projectsDir:"_output/compiled/projects",capabilitiesDir:"_output/compiled/capabilities"});
test("registry composes compiled modules with pinned transitive dependencies",async()=>{
 const root=fixture();try{
  const result=await generateRegistry(options(root));assert.deepEqual(result.capabilityIds,["base","feature"]);assert.deepEqual(result.projectModuleIds,["demo","static"]);
  const source=readFileSync(path.join(root,"_output/source/generated/runtime-registry.ts"),"utf8");
  assert.match(source,/dependencies: \["base"\]/);assert.match(source,/capabilities: \["base","feature"\]/);
  assert.match(source,/\.\.\/\.\.\/compiled\/projects\/demo\/server\.js/);assert.match(source,/\.\.\/\.\.\/compiled\/capabilities\/base\/server\.js/);
  assert.match(source,/id:"static"/);assert.match(source,/export const projectCatalog =/);assert.match(source,/export const buildType = "preview"/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test("unknown pins, version mismatches and dependency cycles fail",async()=>{
 const root=fixture();try{
  const file=path.join(root,"_output/compiled/projects/demo/project.json");
  writeFileSync(file,JSON.stringify({schema_version:1,id:"demo",capabilities:[{id:"missing",version:"1.0.0",tag:"capability/missing/v1.0.0"}]}));
  await assert.rejects(()=>generateRegistry(options(root)),/Unknown project capability/);
  writeFileSync(file,JSON.stringify({schema_version:1,id:"demo",capabilities:[{id:"feature",version:"2.0.0",tag:"capability/feature/v2.0.0"}]}));
  await assert.rejects(()=>generateRegistry(options(root)),/version mismatch/);
  writeFileSync(file,JSON.stringify({schema_version:1,id:"demo",capabilities:[{id:"feature",version:"1.0.0",tag:"capability/feature/v1.0.0"}]}));
  const manifestFile=path.join(root,"_output/compiled/capabilities/base/capability.json"),manifest=JSON.parse(readFileSync(manifestFile,"utf8"));
  manifest.dependencies=[{id:"feature",version:"1.0.0",tag:"capability/feature/v1.0.0"}];writeFileSync(manifestFile,JSON.stringify(manifest));
  await assert.rejects(()=>generateRegistry(options(root)),/cycle/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test("malformed manifests and missing compiled project APIs are rejected",async()=>{
 const root=fixture();try{
  const file=path.join(root,"_output/compiled/capabilities/base/capability.json"),manifest=JSON.parse(readFileSync(file,"utf8"));
  manifest.schema_version=2;writeFileSync(file,JSON.stringify(manifest));
  await assert.rejects(()=>generateRegistry(options(root)),/Invalid capability manifest/);
  manifest.schema_version=1;manifest.dependencies=[];writeFileSync(file,JSON.stringify(manifest));
  rmSync(path.join(root,"_output/compiled/projects/demo/server.js"));
  await assert.rejects(()=>generateRegistry(options(root)),/Missing compiled project server artifact/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test("root routes are allowed and duplicate normalized routes fail",async()=>{
 const root=fixture();try{
  const file=path.join(root,"_output/compiled/projects/demo/project.json"),manifest=JSON.parse(readFileSync(file,"utf8"));
  manifest.route_prefix="/";writeFileSync(file,JSON.stringify(manifest));
  const result=await generateRegistry(options(root)),source=readFileSync(path.join(root,"_output/source/generated/runtime-registry.ts"),"utf8");
  assert.ok(source.includes('"path":"/"'));assert.deepEqual(result.projectModuleIds,["demo","static"]);
  const staticFile=path.join(root,"_output/compiled/projects/static/project.json"),staticProject=JSON.parse(readFileSync(staticFile,"utf8"));
  staticProject.route_prefix="/";writeFileSync(staticFile,JSON.stringify(staticProject));
  await assert.rejects(()=>generateRegistry(options(root)),/same normalized route/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test("module exports must match manifest kind and id",async()=>{
 const root=fixture();try{
  const capabilityFile=path.join(root,"_output/compiled/capabilities/feature/server.js");
  writeFileSync(capabilityFile,"export const capability = { kind: 'project', id: 'feature' };");
  await assert.rejects(()=>generateRegistry(options(root)),/Runtime module identity mismatch for capability feature/);
  writeFileSync(capabilityFile,"export const capability = { kind: 'capability', id: 'feature' };");
  writeFileSync(path.join(root,"_output/compiled/projects/demo/server.js"),"export const project = { kind: 'project', id: 'wrong-id', routes: [] };");
  await assert.rejects(()=>generateRegistry(options(root)),/Runtime module identity mismatch for project demo/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test("standalone runtime keeps the complete project catalogue while loading one project module",async()=>{
 const root=fixture();try{
  const result=await generateRegistry({...options(root),projectIds:["demo"],catalogProjectIds:["demo","static"],standalone:true});
  assert.deepEqual(result.projectModuleIds,["demo"]);
  const source=readFileSync(path.join(root,"_output/source/generated/runtime-registry.ts"),"utf8");
  assert.match(source,/projectCatalog = .*static/);
  assert.ok(source.includes('"path":"/projects/static/"'));
  assert.ok(source.includes('"path":"/projects/demo/"'));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test("standalone registry reads catalogue metadata separately from compiled project modules",async()=>{
 const root=fixture();
 try {
  const catalogDir=path.join(root,"_output/source/catalogue-projects");
  mkdirSync(path.join(catalogDir,"demo"),{recursive:true});
  mkdirSync(path.join(catalogDir,"remote"),{recursive:true});
  writeFileSync(path.join(catalogDir,"demo/project.json"),JSON.stringify({schema_version:1,id:"demo",route_prefix:"/projects/demo",capabilities:[{id:"feature",version:"1.0.0",tag:"capability/feature/v1.0.0"}]}));
  writeFileSync(path.join(catalogDir,"remote/project.json"),JSON.stringify({schema_version:1,id:"remote",title:"Remote",route_prefix:"/projects/remote",capabilities:[{id:"not-compiled-here",version:"2.0.0",tag:"capability/not-compiled-here/v2.0.0"}]}));
  const result=await generateRegistry({...options(root),projectIds:["demo"],catalogProjectIds:["demo","remote"],catalogProjectsDir:"_output/source/catalogue-projects",standalone:true});
  assert.deepEqual(result.projectModuleIds,["demo"]);
  const source=readFileSync(path.join(root,"_output/source/generated/runtime-registry.ts"),"utf8");
  assert.match(source,/projectCatalog = .*remote/);
  assert.ok(source.includes('"/projects/remote/"'));
  assert.ok(!source.includes("not-compiled-here/server.js"));
  assert.ok(!source.includes("remote/server.js"));
 } finally { rmSync(root,{recursive:true,force:true}); }
});
