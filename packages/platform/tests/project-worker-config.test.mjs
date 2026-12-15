import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read=path=>readFileSync(new URL("../../../"+path,import.meta.url),"utf8");
const json=path=>JSON.parse(read(path));
const keys=["$schema","name","main","compatibility_date","workers_dev","previews","assets"];
const assets={directory:"./assets",binding:"ASSETS",not_found_handling:"404-page",run_worker_first:["/*"]};
function verify(id,prodPath,previewPath,ai){
 const prod=json(prodPath),preview=json(previewPath);
 for(const cfg of [prod,preview]){assert.deepEqual(Object.keys(cfg).sort(),[...keys].sort());assert.equal(cfg.name,id);assert.equal(cfg.main,"./_worker.js");assert.match(cfg.compatibility_date,/^\d{4}-\d{2}-\d{2}$/);assert.equal(cfg.workers_dev,true);assert.deepEqual(cfg.assets,assets);}
 assert.deepEqual(prod.previews,{});
 assert.deepEqual(preview.previews,ai?{ai:{binding:"AI"},vars:{AI_ENABLED:"true",AI_MODEL:"@cf/meta/llama-3.1-8b-instruct-fast"}}:{});
}
test("each project owns static Preview and Production Worker configs",()=>{verify("home","projects/home/wrangler.jsonc","projects/home/wrangler.preview.jsonc",false);verify("idea-garden","projects/idea-garden/wrangler.jsonc","projects/idea-garden/wrangler.preview.jsonc",true);});
test("starters scaffold static project-owned Worker configs",()=>{for(const s of ["react-vite","static-site"]){assert.equal(json("starter/"+s+"/wrangler.jsonc").name,"{{PROJECT_ID}}");assert.equal(json("starter/"+s+"/wrangler.preview.jsonc").name,"{{PROJECT_ID}}");}});
test("platform builder consumes explicit project, source, output and Worker entrypoint paths",()=>{const b=read("packages/platform/src/internal/build.mjs");for(const x of ["projectArtifactDir","projectSourceDir","workerEntryPoint","workingDirectory","outputDir","validateArtifactTree","assertSafeOutputDirectory"])assert.ok(b.includes(x));assert.doesNotMatch(b,/process\.cwd\(\)|_src\/selection|scripts\/generate-runtime|runtimeRegistryPath/);});
test("trusted validator preflights the complete artifact tree and enforces identity/binding policy",()=>{const v=read("packages/platform/scripts/validate-worker-artifact.mjs");assert.match(v,/validateArtifactTree\(root\)/);assert.match(v,/config\.name !== c\.projectId/);assert.match(v,/bindings = ai \?/);assert.match(v,/assert\.deepStrictEqual\(config\.previews/);});
test("root orchestration owns project selection, compilation, and runtime registry generation",()=>{const s=read("scripts/build-project-deployment.mjs");for(const x of ["prepare-project-sources.mjs","build-capabilities.mjs","build-project.mjs","generate-runtime-registry.mjs"])assert.ok(s.includes(x));});
