#!/usr/bin/env node
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync,lstatSync} from "node:fs";
import path from "node:path";
import { normalizeProjectRoute } from "./project-routes.mjs";
import {execFileSync} from "node:child_process";
import { outputPaths, projectOutputPaths } from "./build-output-paths.mjs";
const buildType=process.argv[2]??"preview";
const assembleSite=process.argv.includes("--site");
const excluded=new Set([".git","node_modules","dist",".wrangler",".dev.vars",".npmrc",".netrc",".aws",".ssh","credentials","credentials.json","secrets.json","token.json"]);
function validateSource(directory){for(const name of readdirSync(directory)){const lower=name.toLowerCase();if(excluded.has(lower)||lower===".env"||lower.startsWith(".env.")||[".pem",".key",".p12",".pfx"].some(ext=>lower.endsWith(ext)))continue;const entry=path.join(directory,name),stat=lstatSync(entry);if(stat.isSymbolicLink())throw new Error("Project source must not contain symlinks: "+entry);if(stat.isDirectory())validateSource(entry);}}
if(!["preview","production"].includes(buildType))throw new Error("Usage: build-project-app.mjs <preview|production>");
const selection=JSON.parse(readFileSync(path.join(outputPaths.source, "selection.json"),"utf8"));
if(selection.build_type!==buildType)throw new Error("Prepared source build type mismatch.");
if(!Array.isArray(selection.projects)||selection.projects.length!==1)throw new Error("Project application build requires exactly one selected project.");
rmSync(outputPaths.compiledProjects,{recursive:true,force:true});
mkdirSync(outputPaths.compiledProjects,{recursive:true});
if(assembleSite)mkdirSync(outputPaths.site,{recursive:true});
const item=selection.projects[0];
 const workspaceRoot=path.join(outputPaths.source,"workspaces");
 mkdirSync(workspaceRoot,{recursive:true});
 const temp=mkdtempSync(path.join(workspaceRoot,item.id+"-")),source=path.join(temp,item.id);
 try{
  cpSync(path.join(outputPaths.sourceProjects,item.id),source,{recursive:true});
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
    const capRoot=path.join(outputPaths.compiledCapabilities,pin.id),cap=JSON.parse(readFileSync(path.join(capRoot,"capability.json"),"utf8"));
    if(cap.version!==pin.version||pin.tag!=="capability/"+pin.id+"/v"+pin.version)throw new Error("Project "+item.id+" has an unresolved capability pin: "+pin.id);
    if(manifest.framework==="static-site"&&(cap.client_package||Object.keys(cap.client_dependencies??{}).length))throw new Error("Static-site project cannot consume client capability dependencies: "+item.id);
    for(const [name,version] of Object.entries(cap.client_dependencies??{})){if(pkg.dependencies?.[name]!==version)throw new Error(item.id+" must declare "+name+" at "+version+" for "+pin.id);}
    if(cap.client_package){if(!pkg.dependencies?.[cap.client_package])throw new Error(item.id+" must declare "+cap.client_package);pkg.dependencies[cap.client_package]="file:"+capRoot;}
   }
   writeFileSync(packageFile,JSON.stringify(pkg,null,2)+"\n");
   const outputDir=projectOutputPaths(item.id).compiled;
   rmSync(outputDir,{recursive:true,force:true});mkdirSync(outputDir,{recursive:true});
   const env={...process.env,BUILD_TYPE:buildType,VITE_BUILD_TYPE:buildType,VITE_SUPABASE_APP_ID:item.id,PROJECT_BUILD_OUTPUT_DIR:outputDir};
   for(const key of ["CLOUDFLARE_API_TOKEN","CF_API_TOKEN","CLOUDFLARE_API_KEY","SUPABASE_SERVICE_ROLE_KEY"])delete env[key];
   if(buildType==="preview"){for(const key of Object.keys(env))if(key.startsWith("VITE_"))delete env[key];for(const key of ["VITE_SUPABASE_URL","VITE_SUPABASE_PUBLISHABLE_KEY","VITE_TURNSTILE_SITE_KEY"])if(process.env[key])env[key]=process.env[key];env.VITE_BUILD_TYPE=buildType;env.VITE_SUPABASE_APP_ID=item.id;}
   execFileSync("npm",["install","--prefix",source,"--no-package-lock","--no-audit","--no-fund"],{env,stdio:"inherit"});
   execFileSync("npm",["run","build"],{cwd:source,env,stdio:"inherit"});
  }
  const dist=outputDir;
  if(!existsSync(path.join(dist,"project.json")))cpSync(manifestFile,path.join(dist,"project.json"));
  if(!existsSync(path.join(dist,"index.html")))throw new Error(item.id+" build did not produce dist/index.html");
  if(manifest.server_entry&&!existsSync(path.join(dist,"server.js")))throw new Error(item.id+" did not produce dist/server.js");
  if(assembleSite){
  const routePrefix=normalizeProjectRoute(manifest.route_prefix??("/projects/"+item.id));
  const publicDir=path.join(outputPaths.site,routePrefix.replace(/^\\/+|\\/+$/g,""));
  mkdirSync(publicDir,{recursive:true});
  for(const entry of readdirSync(dist))if(entry!=="server.js")cpSync(path.join(dist,entry),path.join(publicDir,entry),{recursive:true});
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
if(assembleSite){
  mkdirSync(path.join(outputPaths.site,"portfolio"),{recursive:true});
  cpSync(path.join(outputPaths.sourcePortfolio,"portfolio.json"),path.join(outputPaths.site,"portfolio/portfolio.json"));
}
console.log("Built project " + item.id + " application artifact for " + buildType + ".");
