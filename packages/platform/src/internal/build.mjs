import {cpSync,existsSync,mkdirSync,readdirSync,readFileSync,rmSync} from "node:fs";
import path from "node:path";
import {build as esbuild} from "esbuild";
import {requireAbsolutePaths,requireProjectConfig} from "./config.mjs";
export async function buildWorkerArtifact(input){
 const c=requireAbsolutePaths(requireProjectConfig(input,["preview","production"]),["projectArtifactDir","projectSourceDir","runtimeRegistryPath","workerEntryPoint","workingDirectory","outputDir"]);
 const manifestFile=path.join(c.projectArtifactDir,"project.json");
 if(!existsSync(manifestFile)||!existsSync(path.join(c.projectArtifactDir,"index.html")))throw new Error("Project build artifact is incomplete: "+c.projectId);
 const manifest=JSON.parse(readFileSync(manifestFile,"utf8"));if(manifest.id!==c.projectId)throw new Error("Project artifact identity mismatch.");
 for(const file of ["wrangler.jsonc","wrangler.preview.jsonc"])if(!existsSync(path.join(c.projectSourceDir,file)))throw new Error("Project-owned Worker config missing: "+file);
 rmSync(c.outputDir,{recursive:true,force:true});mkdirSync(path.join(c.outputDir,"assets"),{recursive:true});
 for(const entry of readdirSync(c.projectArtifactDir))if(entry!=="server.js")cpSync(path.join(c.projectArtifactDir,entry),path.join(c.outputDir,"assets",entry),{recursive:true});
 for(const file of ["wrangler.jsonc","wrangler.preview.jsonc"])cpSync(path.join(c.projectSourceDir,file),path.join(c.outputDir,file));
 const bundle=path.join(c.outputDir,"_worker.js");
 await esbuild({entryPoints:[c.workerEntryPoint],bundle:true,format:"esm",platform:"browser",target:"es2022",outfile:bundle,absWorkingDir:c.workingDirectory});
 if(!existsSync(bundle))throw new Error("Worker bundle was not produced.");
 console.log("Built "+c.buildType+" Worker artifact for "+c.projectId+".");return{projectId:c.projectId,outputDir:c.outputDir};
}
