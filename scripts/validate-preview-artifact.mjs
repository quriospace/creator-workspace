#!/usr/bin/env node
import {existsSync,lstatSync,readFileSync,readdirSync,statSync} from "node:fs";
import path from "node:path";
const root=path.resolve(process.argv[2]??"_site"),fail=m=>{console.error("Site artifact validation failed: "+m);process.exit(1);};
const required=relative=>{const file=path.join(root,relative);if(!existsSync(file)||!lstatSync(file).isFile())fail("Missing "+relative);return file;};
const blocked=new Set([".git","node_modules",".wrangler",".dev.vars",".npmrc",".netrc",".aws",".ssh","_routes.json","credentials","credentials.json","secrets.json","token.json"]);
function inspect(dir){for(const name of readdirSync(dir)){const file=path.join(dir,name),stat=lstatSync(file),lower=name.toLowerCase();if(blocked.has(lower)||lower===".env"||lower.startsWith(".env.")||/\.(pem|key|p12|pfx)$/i.test(name))fail("Forbidden "+file);if(stat.isSymbolicLink())fail("Symlink "+file);if(stat.isDirectory())inspect(file);else if(!stat.isFile())fail("Unsupported "+file);}}
if(existsSync(path.join(root,"capabilities")))fail("Capability source/build files must not be public assets");
const worker=required("_worker.js");if(statSync(worker).size<100)fail("Worker bundle too small");const assetsIgnore=readFileSync(required(".assetsignore"),"utf8").trim().split(/\r?\n/);if(!assetsIgnore.includes("_worker.js"))fail("Worker entrypoint must be excluded from static assets");
const portfolio=JSON.parse(readFileSync(required("portfolio/portfolio.json"),"utf8"));if(portfolio.schema_version!==1||!Array.isArray(portfolio.projects))fail("Invalid portfolio manifest");
const expectedProjectDirs=[];
for(const p of portfolio.projects){const id=p.project_id;if(typeof id!=="string"||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||expectedProjectDirs.includes(id)||p.tag!=="project/"+id+"/v"+p.version)fail("Invalid project entry");const route=p.route_prefix??("/projects/"+id);if(typeof route!=="string"||!/^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(route))fail("Invalid route prefix for "+id);const base=route.replace(/^\/+|\/+$/g,"");const manifest=JSON.parse(readFileSync(required(path.join(base,"project.json")),"utf8"));if(manifest.id!==id||(manifest.route_prefix??("/projects/"+id))!==route)fail("Project route manifest mismatch: "+id);required(path.join(base,"index.html"));if(existsSync(path.join(root,base,"server.js")))fail("Compiled project server module must not be public: "+id);if(route.startsWith("/projects/"))expectedProjectDirs.push(id);}
const projectDir=path.join(root,"projects"),actual=existsSync(projectDir)?readdirSync(projectDir).sort():[];if(JSON.stringify(actual)!==JSON.stringify(expectedProjectDirs.sort()))fail("Project output does not match selected portfolio manifest");
inspect(root);console.log("Site artifact valid.");
