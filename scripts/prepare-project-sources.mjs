#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const buildType = process.argv[2];
if (!["preview", "production"].includes(buildType)) throw new Error("Usage: prepare-project-sources.mjs <preview|production>");
rmSync("_src", { recursive: true, force: true });
mkdirSync("_src/projects", { recursive: true });
const registry = JSON.parse(readFileSync("projects/index.json", "utf8"));
const portfolio = JSON.parse(readFileSync("portfolio/portfolio.json", "utf8"));
const selected = buildType === "preview"
  ? registry.projects.map(({ id }) => ({ id }))
  : portfolio.projects.map(({ project_id: id, tag }) => ({ id, tag }));
const blocked = new Set([".git","node_modules","dist",".wrangler",".dev.vars",".npmrc",".netrc",".aws",".ssh",".ds_store","thumbs.db","credentials","credentials.json","secrets.json","token.json"]);
function excluded(name) { const n=name.toLowerCase(); return blocked.has(n)||n===".env"||n.startsWith(".env.")||[".pem",".key",".p12",".pfx"].some(ext=>n.endsWith(ext)); }
function copySafe(source,destination) {
  cpSync(source,destination,{recursive:true,filter(entry){
    const relative=path.relative(source,entry);
    return !relative || !relative.split(path.sep).some(excluded);
  }});
}
const entries=[];
for (const item of selected) {
  const target=path.resolve("_src/projects",item.id);
  mkdirSync(target,{recursive:true});
  if (buildType==="preview") {
    copySafe(path.resolve("projects",item.id),target);
  } else {
    const archive=execFileSync("git",["archive","--format=tar",item.tag,"projects/"+item.id+"/"]);
    execFileSync("tar",["-x","-C",target,"--strip-components=2"],{input:archive});
  }
  const manifest=JSON.parse(readFileSync(path.join(target,"project.json"),"utf8"));
  if(manifest.id!==item.id) throw new Error("Project ID mismatch: "+item.id);
  entries.push({id:item.id,version:manifest.current_version,tag:item.tag??null});
}
const published = buildType==="preview"
  ? entries.map(item=>{const m=JSON.parse(readFileSync(path.join("_src/projects",item.id,"project.json"),"utf8"));return {project_id:item.id,version:item.version,tag:"project/"+item.id+"/v"+item.version,title:m.title,summary:m.summary,category:m.category,route_prefix:m.route_prefix??("/projects/"+item.id)};})
  : portfolio.projects.map(item=>{const m=JSON.parse(readFileSync(path.join("_src/projects",item.project_id,"project.json"),"utf8"));return {...item,route_prefix:item.route_prefix??m.route_prefix??("/projects/"+item.project_id)};});
mkdirSync("_src/portfolio",{recursive:true});
writeFileSync("_src/selection.json",JSON.stringify({schema_version:1,build_type:buildType,projects:entries},null,2)+"\n");
writeFileSync("_src/portfolio/portfolio.json",JSON.stringify({schema_version:1,projects:published},null,2)+"\n");
console.log("Prepared "+entries.length+" project source(s) for "+buildType+".");
