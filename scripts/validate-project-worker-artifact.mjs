#!/usr/bin/env node
import assert from "node:assert/strict";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { projectWorkerConfig } from "./project-worker-config.mjs";
const id=process.env.PROJECT_ID,mode=process.env.PROJECT_BUILD_TYPE;
if(!id||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))throw new Error("PROJECT_ID is invalid.");
if(!["preview","production"].includes(mode))throw new Error("PROJECT_BUILD_TYPE must be preview or production.");
const root=path.resolve("_project-workers",id),fail=message=>{throw new Error("Project Worker artifact rejected: "+message);};
const manifest=JSON.parse(readFileSync(path.join(root,"assets/project.json"),"utf8"));if(manifest.id!==id)fail("project manifest identity mismatch.");
const expected=projectWorkerConfig(id,mode),actual=JSON.parse(readFileSync(path.join(root,mode==="preview"?"wrangler.preview.jsonc":"wrangler.jsonc"),"utf8"));
assert.deepStrictEqual(actual,expected,"Worker config must exactly match trusted platform configuration.");
if(lstatSync(path.join(root,"_worker.js")).size<100)fail("Worker bundle is missing or too small.");
if(!lstatSync(path.join(root,"assets/index.html")).isFile())fail("project index.html is missing.");
if(pathExists(path.join(root,"assets/server.js")))fail("private server.js was copied into public assets.");
const forbidden=new Set([".git","node_modules",".wrangler",".dev.vars",".npmrc",".netrc","credentials","credentials.json","secrets.json","token.json"]);
function inspect(directory){for(const entry of readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name),lower=entry.name.toLowerCase();if(entry.isSymbolicLink()||forbidden.has(lower)||lower===".env"||lower.startsWith(".env.")||/\.(pem|key|p12|pfx)$/i.test(lower))fail("forbidden artifact entry "+file);if(entry.isDirectory())inspect(file);else if(!entry.isFile())fail("unsupported artifact entry "+file);}}
function pathExists(file){try{lstatSync(file);return true;}catch{return false;}}
inspect(root);console.log("Trusted validation passed for "+mode+" project Worker artifact "+id+".");
