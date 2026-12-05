import {appendFileSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const GROUPS=["build","backend","e2e","release","scripts","mcp","validation","production","release_tags"];
const WORKFLOWS=new Set([".github/workflows/validate-workspace.yml",".github/workflows/preview-projects.yml",".github/workflows/deploy-production.yml"]);
export function detectScope(files,{runAll=false}={}) {
 const selected=Object.fromEntries(GROUPS.map(g=>[g,runAll]));if(runAll)return selected;
 for(const raw of files){const f=raw.replace(/^\.\//,"");if(!f)continue;
  if(WORKFLOWS.has(f))selected.validation=true;
  if(f==="scripts/detect-validation-scope.mjs"||f==="tests/validation-scope.test.mjs"){selected.validation=true;continue;}
  if(f.startsWith("scripts/"))selected.scripts=true;
  if(f.startsWith("tools/remote-playwright-mcp/")||f===".github/workflows/deploy-remote-playwright-mcp.yml"||f==="kit/manifest.json")selected.mcp=true;
  if(f.startsWith("scripts/")||f.startsWith("projects/")||f.startsWith("starter/")||f.startsWith("portfolio/")||f.startsWith("shared/")||f.startsWith("assets/")||f.startsWith("content/")||f.startsWith("images/")||f.startsWith("capabilities/")||f.startsWith("platform/")||f==="src/worker.ts"||f.startsWith("schemas/")||f==="projects/index.json"||f==="package.json"||f==="index.html"||f==="wrangler.jsonc")selected.build=true;
  if(f.startsWith("supabase/")||f==="scripts/validate-backend.mjs"||/^projects\/[^/]+\/src\/lib\//.test(f)||f.startsWith("capabilities/supabase-data/"))selected.backend=true;
  if(f.startsWith("tests/e2e/")||f.startsWith("tests/runtime")||f==="playwright.config.ts"||f.startsWith("projects/")||f.startsWith("capabilities/")||f.startsWith("platform/")||f==="scripts/build-runtime.sh"||f==="scripts/generate-runtime-registry.mjs"||f.startsWith("assets/")||f.startsWith("content/")||f.startsWith("images/")||f.startsWith("shared/")||f==="src/worker.ts"||f==="index.html"||f==="package.json")selected.e2e=true;
  if(f==="scripts/create-release-tags.sh"||f.startsWith("releases/")||f==="portfolio/portfolio.json")selected.release=true;
  if(f.startsWith("capabilities/")||f.startsWith("platform/")||f==="src/worker.ts"||f==="scripts/build-runtime.sh"||f==="scripts/generate-runtime-registry.mjs"||f==="index.html"||f.startsWith("assets/")||f.startsWith("content/")||f.startsWith("images/")||f.startsWith("shared/")||f.startsWith("portfolio/")||f==="package.json"||f==="wrangler.jsonc"||f==="scripts/build-worker-assets.sh"||f==="scripts/write-creator-profile.mjs"||/^releases\/requests\/[^/]+\.json$/.test(f))selected.production=true;
  if(/^releases\/requests\/[^/]+\.json$/.test(f))selected.release_tags=true;
 }
 return selected;
}
function resolveFiles(){const event=process.env.EVENT_NAME;if(event==="workflow_dispatch")return {files:[],runAll:true,base:null,head:process.env.HEAD_SHA||null};let base,head;if(event==="pull_request"){base=process.env.PR_BASE_SHA;head=process.env.PR_HEAD_SHA;}else{base=process.env.PUSH_BEFORE_SHA;head=process.env.HEAD_SHA;}if(!base||!head||/^0+$/.test(base))return {files:[],runAll:true,base:base||null,head:head||null};const files=execFileSync("git",["diff","--name-only",base,head],{encoding:"utf8"}).split("\n");return {files,runAll:false,base,head};}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const r=resolveFiles(),scope=detectScope(r.files,{runAll:r.runAll});scope.base_sha=r.base;scope.head_sha=r.head;const output=GROUPS.map(g=>g+"="+scope[g]+"\n").join("");if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,output);else process.stdout.write(output);if(process.env.SCOPE_JSON_PATH)writeFileSync(process.env.SCOPE_JSON_PATH,JSON.stringify(scope)+"\n");}
