#!/usr/bin/env node
import assert from "node:assert/strict";
import {existsSync,lstatSync,readdirSync,readFileSync} from "node:fs";
import path from "node:path";
import {parseConfigArg,requireAbsolutePaths,requireProjectConfig} from "../src/internal/config.mjs";
const c=requireAbsolutePaths(requireProjectConfig(parseConfigArg(),["preview","production"]),["artifactDir"]),root=c.artifactDir;
const fail=m=>{throw new Error("Single-project Worker artifact rejected: "+m);};
const forbidden=new Set([".git","node_modules",".wrangler",".dev.vars",".npmrc",".netrc","credentials","credentials.json","secrets.json","token.json"]);
function inspect(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name),n=e.name.toLowerCase();if(e.isSymbolicLink()||forbidden.has(n)||n===".env"||n.startsWith(".env.")||/\.(pem|key|p12|pfx)$/i.test(n))fail("forbidden artifact entry "+f);if(e.isDirectory())inspect(f);else if(!e.isFile())fail("unsupported artifact entry "+f);}}
const stat=lstatSync(root);if(!stat.isDirectory()||stat.isSymbolicLink())fail("artifact root must be a real directory.");inspect(root);
const manifest=JSON.parse(readFileSync(path.join(root,"assets/project.json"),"utf8"));if(manifest.id!==c.projectId)fail("project manifest identity mismatch.");
const keys=["$schema","name","main","compatibility_date","workers_dev","previews","assets"],assets={directory:"./assets",binding:"ASSETS",not_found_handling:"404-page",run_worker_first:["/*"]};
const ai=(manifest.capabilities??[]).some(x=>["ai-inference","learning-assistant"].includes(x.id)),bindings=ai?{ai:{binding:"AI"},vars:{AI_ENABLED:"true",AI_MODEL:"@cf/meta/llama-3.1-8b-instruct-fast"}}:{};
function check(file,mode){const x=JSON.parse(readFileSync(path.join(root,file),"utf8"));assert.deepStrictEqual(Object.keys(x).sort(),[...keys].sort());if(x.$schema!=="node_modules/wrangler/config-schema.json"||x.name!==c.projectId||x.name.length>63||x.main!=="./_worker.js"||typeof x.compatibility_date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(x.compatibility_date)||x.workers_dev!==true)fail(file+" has invalid Worker identity/config.");assert.deepStrictEqual(x.assets,assets);assert.deepStrictEqual(x.previews,mode==="preview"?bindings:{});}
check("wrangler.jsonc","production");check("wrangler.preview.jsonc","preview");
const selected=path.join(root,c.buildType==="preview"?"wrangler.preview.jsonc":"wrangler.jsonc");
if(!lstatSync(selected).isFile()||!lstatSync(path.join(root,"_worker.js")).isFile()||lstatSync(path.join(root,"_worker.js")).size<100||!lstatSync(path.join(root,"assets/index.html")).isFile())fail("required artifact file missing.");
if(existsSync(path.join(root,"assets/server.js")))fail("private server.js copied into public assets.");
console.log("Validated "+c.buildType+" Worker artifact for "+c.projectId+".");
