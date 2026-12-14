import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { projectContext, runNodeScript, workspaceRoot } from "./workspace.mjs";
function requireEnv(name) { const value=process.env[name]; if(!value) throw new Error("Missing required environment variable "+name+"."); return value; }
function selectedArtifact(root) {
 const id=process.env.PROJECT_ID || projectContext().id; if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error("PROJECT_ID is invalid.");
 const artifactDir=path.join(root,"_project-workers",id);
 for(const file of ["_worker.js","assets/index.html","assets/project.json","wrangler.jsonc","wrangler.preview.jsonc"]) if(!existsSync(path.join(artifactDir,file))) throw new Error("Validated project artifact is incomplete: "+id+" ("+file+").");
 const manifest=JSON.parse(readFileSync(path.join(artifactDir,"assets/project.json"),"utf8")); if(manifest.id!==id) throw new Error("Project artifact identity mismatch.");
 return{id,artifactDir};
}
function wranglerPath(root){const cli=path.join(root,"node_modules",".bin",process.platform==="win32"?"wrangler.cmd":"wrangler");if(!existsSync(cli))throw new Error("Wrangler is not installed in the workspace. Install the pinned Wrangler CLI first.");return cli;}
function runWrangler(root,args){execFileSync(wranglerPath(root),args,{cwd:root,env:process.env,stdio:"inherit"});}
function captureWrangler(root,args){const output=execFileSync(wranglerPath(root),args,{cwd:root,env:process.env,encoding:"utf8"});process.stdout.write(output);return output;}
function secretsFile(values,format="json"){const dir=mkdtempSync(path.join(os.tmpdir(),"platform-deployment-secrets-"));const file=path.join(dir,format==="env"?"secrets.env":"secrets.json");const content=format==="env"?Object.entries(values).map(([key,value])=>key+"="+JSON.stringify(value)).join("\n")+"\n":JSON.stringify(values);writeFileSync(file,content,{mode:0o600});return{file,cleanup:()=>rmSync(dir,{recursive:true,force:true})};}
function turnstileSecrets(){const values={TURNSTILE_SITE_KEY:requireEnv("TURNSTILE_SITE_KEY"),TURNSTILE_SECRET_KEY:requireEnv("TURNSTILE_SECRET_KEY"),TURNSTILE_SESSION_SECRET:requireEnv("TURNSTILE_SESSION_SECRET")};if(values.TURNSTILE_SESSION_SECRET.length<32)throw new Error("TURNSTILE_SESSION_SECRET must contain at least 32 characters.");return values;}
function buildDeployment(mode){const{root,id}=projectContext();runNodeScript(root,"scripts/prepare-project-sources.mjs",[mode,id]);runNodeScript(root,"scripts/build-capabilities.mjs");runNodeScript(root,"scripts/build-project.mjs",[mode]);runNodeScript(root,"packages/platform/scripts/build-project-worker.mjs",[mode,id]);return{root,id,artifactDir:path.join(root,"_project-workers",id)};}
export function deployPreviewArtifact(){
 const root=workspaceRoot(),{id,artifactDir}=selectedArtifact(root),pr=requireEnv("PR_NUMBER"),sha=requireEnv("PREVIEW_HEAD_SHA");
 if(!/^\d+$/.test(pr))throw new Error("PR_NUMBER must be a positive integer.");if(!/^[0-9a-f]{40}$/i.test(sha))throw new Error("PREVIEW_HEAD_SHA must be a full commit SHA.");requireEnv("CLOUDFLARE_API_TOKEN");
 const secret=secretsFile(turnstileSecrets(),"env");
 try{const output=captureWrangler(root,["preview","--ignore-base-config","--config",path.join(artifactDir,"wrangler.preview.jsonc"),"--secrets-file",secret.file,"--name","pr-"+pr,"--tag",sha,"--message","PR #"+pr+" project "+id+" preview for "+sha,"--json"]);const start=output.indexOf("{");if(start<0)throw new Error("Wrangler did not return Preview deployment JSON.");const result=JSON.parse(output.slice(start, output.lastIndexOf("}") + 1));const url=result.preview?.urls?.[0];if(!url||!/^https:\/\//.test(url))throw new Error("Wrangler did not return a valid project Preview URL.");if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,"preview_url="+url+"\n");return{id,url};}finally{secret.cleanup();}
}
export function deployProductionArtifact(){
 if(process.env.GITHUB_REF!=="refs/heads/main")throw new Error("Project Production deployment is allowed only from main.");if(process.env.CONFIRM_PRODUCTION!=="true")throw new Error("Set CONFIRM_PRODUCTION=true after the protected Production approval.");
 const root=workspaceRoot(),{artifactDir}=selectedArtifact(root);requireEnv("CLOUDFLARE_API_TOKEN");
 const secret=secretsFile(turnstileSecrets());
 try{runWrangler(root,["deploy","--config",path.join(artifactDir,"wrangler.jsonc")]);runWrangler(root,["secret","bulk",secret.file,"--config",path.join(artifactDir,"wrangler.jsonc")]);}finally{secret.cleanup();}
}
export function deletePreviewArtifact() {
  const root = workspaceRoot();
  const id = requireEnv("PROJECT_ID");
  const pr = requireEnv("PR_NUMBER");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || !/^\d+$/.test(pr)) {
    throw new Error("Invalid project Preview cleanup identity.");
  }
  requireEnv("CLOUDFLARE_API_TOKEN");
  const projectConfig = path.join(root, "projects", id, "wrangler.preview.jsonc");
  const config = existsSync(projectConfig) ? projectConfig : path.join(root, "wrangler.preview.jsonc");
  try {
    runWrangler(root, [
      "preview", "delete", "--ignore-base-config", "--config", config,
      "--name", "pr-" + pr, "--worker-name", id, "--skip-confirmation"
    ]);
  } catch (error) {
    const output = String(error.stderr ?? "") + String(error.stdout ?? "") + String(error.message ?? "");
    if (/not found|does not exist|no preview|could not find/i.test(output)) return;
    throw error;
  }
}

export function buildPreviewArtifact() {
  return buildDeployment("preview");
}

export function buildProductionArtifact() {
  return buildDeployment("production");
}
