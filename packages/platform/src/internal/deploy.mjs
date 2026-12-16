import {execFileSync} from "node:child_process";
import {appendFileSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {requireAbsolutePaths,requireProjectConfig} from "./config.mjs";
const require=createRequire(import.meta.url);
const wrangler=require.resolve("wrangler/bin/wrangler.js");
function env(name){const value=process.env[name];if(!value)throw new Error("Missing required environment variable "+name+".");return value;}
function secretFile(values,format="json"){const dir=mkdtempSync(path.join(os.tmpdir(),"platform-secrets-")),file=path.join(dir,format==="env"?"secrets.env":"secrets.json");writeFileSync(file,format==="env"?Object.entries(values).map(([k,v])=>k+"="+JSON.stringify(v)).join("\n")+"\n":JSON.stringify(values),{mode:0o600});return{file,cleanup:()=>rmSync(dir,{recursive:true,force:true})};}
function turnstileSecrets(){const values={TURNSTILE_SITE_KEY:env("TURNSTILE_SITE_KEY"),TURNSTILE_SECRET_KEY:env("TURNSTILE_SECRET_KEY"),TURNSTILE_SESSION_SECRET:env("TURNSTILE_SESSION_SECRET")};if(values.TURNSTILE_SESSION_SECRET.length<32)throw new Error("TURNSTILE_SESSION_SECRET must contain at least 32 characters.");return values;}
function run(c,args,capture=false){const result=execFileSync(process.execPath,[wrangler,...args],{cwd:c.workingDirectory,env:process.env,encoding:capture?"utf8":undefined,stdio:capture?["inherit","pipe","inherit"]:"inherit"});if(capture)process.stdout.write(result);return result;}
function assertProductionFreshness(c){
 const expected=env("GITHUB_SHA");
 if(!/^[0-9a-f]{40}$/i.test(expected))throw new Error("GITHUB_SHA is invalid; refusing Production deployment.");
 execFileSync("git",["fetch","--no-tags","origin","main"],{cwd:c.workingDirectory,env:process.env,stdio:"inherit"});
 const current=execFileSync("git",["rev-parse","origin/main"],{cwd:c.workingDirectory,env:process.env,encoding:"utf8"}).trim();
 if(current!==expected)throw new Error("Main advanced after Production secret verification; refusing stale Worker deployment.");
}
export function deployPreviewArtifact(input){
 const c=requireAbsolutePaths(requireProjectConfig(input,["preview"]),["wranglerConfigPath","workingDirectory"]);
 const pr=env("PR_NUMBER"),sha=env("PREVIEW_HEAD_SHA");if(!/^\d+$/.test(pr)||!/^[0-9a-f]{40}$/i.test(sha))throw new Error("Invalid Preview PR identity.");env("CLOUDFLARE_API_TOKEN");
 const secret=secretFile(turnstileSecrets(),"env");
 try{const output=run(c,["preview","--ignore-base-config","--config",c.wranglerConfigPath,"--secrets-file",secret.file,"--name","pr-"+pr,"--tag",sha,"--message","PR #"+pr+" project "+c.projectId+" preview for "+sha,"--json"],true);const start=output.indexOf("{"),result=JSON.parse(output.slice(start,output.lastIndexOf("}")+1)),url=result.preview?.urls?.[0];if(!url||!/^https:\/\//.test(url))throw new Error("Wrangler did not return a valid Preview URL.");if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,"preview_url="+url+"\n");return{projectId:c.projectId,url};}finally{secret.cleanup();}
}
export function deployProductionArtifact(input){
 const c=requireAbsolutePaths(requireProjectConfig(input,["production"]),["wranglerConfigPath","workingDirectory"]);
 if(process.env.GITHUB_REF!=="refs/heads/main"||process.env.CONFIRM_PRODUCTION!=="true")throw new Error("Production deployment requires main and explicit confirmation.");env("CLOUDFLARE_API_TOKEN");
 const secret=secretFile(turnstileSecrets());
 try {
  run(c, ["secret", "bulk", secret.file, "--config", c.wranglerConfigPath]);
  const listing = run(c, ["secret", "list", "--config", c.wranglerConfigPath], true);
  for (const name of ["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY", "TURNSTILE_SESSION_SECRET"]) {
   if (!listing.includes(name)) throw new Error("Production Worker secret verification failed: " + name);
  }
  assertProductionFreshness(c);
  run(c, ["deploy", "--config", c.wranglerConfigPath]);
 } finally { secret.cleanup(); }
}
export function deletePreviewArtifact(input){
 const c=requireAbsolutePaths(requireProjectConfig(input,["preview"]),["wranglerConfigPath","workingDirectory"]),pr=env("PR_NUMBER");if(!/^\d+$/.test(pr))throw new Error("PR_NUMBER is invalid.");env("CLOUDFLARE_API_TOKEN");
 try{run(c,["preview","delete","--ignore-base-config","--config",c.wranglerConfigPath,"--name","pr-"+pr,"--worker-name",c.projectId,"--skip-confirmation"]);}catch(error){if(/not found|does not exist|no preview|could not find/i.test(String(error.stderr??"")+String(error.message??"")))return;throw error;}
}
