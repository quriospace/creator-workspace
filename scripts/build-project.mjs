#!/usr/bin/env node
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync,lstatSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeProjectRoute } from "./project-routes.mjs";
import {execFileSync} from "node:child_process";
const buildType=process.argv[2]??"preview";
const excluded=new Set([".git","node_modules","dist",".wrangler",".dev.vars",".npmrc",".netrc",".aws",".ssh","credentials","credentials.json","secrets.json","token.json"]);
function validateSource(directory){for(const name of readdirSync(directory)){const lower=name.toLowerCase();if(excluded.has(lower)||lower===".env"||lower.startsWith(".env.")||[".pem",".key",".p12",".pfx"].some(ext=>lower.endsWith(ext)))continue;const entry=path.join(directory,name),stat=lstatSync(entry);if(stat.isSymbolicLink())throw new Error("Project source must not contain symlinks: "+entry);if(stat.isDirectory())validateSource(entry);}}
if(!["preview","production"].includes(buildType))throw new Error("Usage: build-project.mjs <preview|production>");
const selection=JSON.parse(readFileSync("_src/selection.json","utf8"));
if(selection.build_type!==buildType)throw new Error("Prepared source build type mismatch.");
if(!Array.isArray(selection.projects)||selection.projects.length!==1)throw new Error("Project application build requires exactly one selected project.");
rmSync("_build/projects",{recursive:true,force:true});rmSync("_site/projects",{recursive:true,force:true});
mkdirSync("_build/projects",{recursive:true});mkdirSync("_site/projects",{recursive:true});
const item=selection.projects[0];
 const temp=mkdtempSync(path.join(os.tmpdir(),"creator-project-")),source=path.join(temp,item.id);
 try{
  cpSync(path.resolve("_src/projects",item.id),source,{recursive:true});
  validateSource(source);
  const manifestFile=path.join(source,"project.json"),manifest=JSON.parse(readFileSync(manifestFile,"utf8"));
  if(manifest.id!==item.id)throw new Error("Project manifest mismatch: "+item.id);
  if(!["react-vite","static-site"].includes(manifest.framework))throw new Error("Unsupported or missing project framework: "+item.id);
  if(manifest.framework==="react-vite"&&!existsSync(path.join(source,"vite.config.ts")))throw new Error("React/Vite project is missing vite.config.ts: "+item.id);
  if(manifest.framework==="static-site"&&(!existsSync(path.join(source,"styles.css"))||!existsSync(path.join(source,"app.js"))))throw new Error("Static-site project is missing styles.css or app.js: "+item.id);
  const packageFile=path.join(source,"package.json");
  if(!existsSync(packageFile))throw new Error("Project package.json is required: "+item.id);
  {
   const pkg=JSON.parse(readFileSync(packageFile,"utf8"));
   for(const pin of manifest.capabilities??[]){
    const capRoot=path.resolve("_build/capabilities",pin.id),cap=JSON.parse(readFileSync(path.join(capRoot,"capability.json"),"utf8"));
    if(cap.version!==pin.version||pin.tag!=="capability/"+pin.id+"/v"+pin.version)throw new Error("Project "+item.id+" has an unresolved capability pin: "+pin.id);
    if(manifest.framework==="static-site"&&(cap.client_package||Object.keys(cap.client_dependencies??{}).length))throw new Error("Static-site project cannot consume client capability dependencies: "+item.id);
    for(const [name,version] of Object.entries(cap.client_dependencies??{})){if(pkg.dependencies?.[name]!==version)throw new Error(item.id+" must declare "+name+" at "+version+" for "+pin.id);}
    if(cap.client_package){if(!pkg.dependencies?.[cap.client_package])throw new Error(item.id+" must declare "+cap.client_package);pkg.dependencies[cap.client_package]="file:"+capRoot;}
   }
   writeFileSync(packageFile,JSON.stringify(pkg,null,2)+"\n");
   const env={...process.env,BUILD_TYPE:buildType,VITE_BUILD_TYPE:buildType,VITE_SUPABASE_APP_ID:item.id};
   for(const key of ["CLOUDFLARE_API_TOKEN","CF_API_TOKEN","CLOUDFLARE_API_KEY","SUPABASE_SERVICE_ROLE_KEY"])delete env[key];
   if(buildType==="preview"){for(const key of Object.keys(env))if(key.startsWith("VITE_"))delete env[key];for(const key of ["VITE_SUPABASE_URL","VITE_SUPABASE_PUBLISHABLE_KEY","VITE_TURNSTILE_SITE_KEY"])if(process.env[key])env[key]=process.env[key];env.VITE_BUILD_TYPE=buildType;env.VITE_SUPABASE_APP_ID=item.id;}
   execFileSync("npm",["install","--prefix",source,"--no-package-lock","--no-audit","--no-fund"],{env,stdio:"inherit"});
   execFileSync("npm",["run","build"],{cwd:source,env,stdio:"inherit"});
  }
  const dist=path.join(source,"dist");
  if(!existsSync(path.join(dist,"project.json")))cpSync(manifestFile,path.join(dist,"project.json"));
  if(!existsSync(path.join(dist,"index.html")))throw new Error(item.id+" build did not produce dist/index.html");
  if(manifest.server_entry&&!existsSync(path.join(dist,"server.js")))throw new Error(item.id+" did not produce dist/server.js");
  const runtime=path.join("_build/projects",item.id);
  const routePrefix=normalizeProjectRoute(manifest.route_prefix??("/projects/"+item.id));
 const publicDir=path.join("_site",routePrefix.replace(/^\/+|\/+$/g,""));
  mkdirSync(runtime,{recursive:true});mkdirSync(publicDir,{recursive:true});
  cpSync(dist,runtime,{recursive:true});
  for(const entry of readdirSync(dist))if(entry!=="server.js")cpSync(path.join(dist,entry),path.join(publicDir,entry),{recursive:true});
 }finally{rmSync(temp,{recursive:true,force:true});}
cpSync("_src/portfolio/portfolio.json","_site/portfolio/portfolio.json");
console.log("Built project " + item.id + " application artifact for " + buildType + ".");
