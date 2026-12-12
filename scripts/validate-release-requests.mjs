import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const REQUEST_DIRECTORY="releases/requests";
const validId=value=>typeof value==="string"&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const validVersion=value=>typeof value==="string"&&/^\d+\.\d+\.\d+$/.test(value);
const readJson=file=>JSON.parse(readFileSync(file,"utf8"));
const fail=message=>{throw new Error("Release request validation failed: "+message);};

export function resolvePushBaseSha({root=process.cwd(),baseSha,headSha}={}) {
  if(!baseSha||/^0+$/.test(baseSha)) return baseSha;
  try {
    execFileSync("git",["cat-file","-e",baseSha+"^{commit}"],{cwd:root,stdio:"ignore"});
    return baseSha;
  } catch {}
  if(!headSha) fail("push base commit is unavailable and the push head SHA is missing");
  try {
    const parent=execFileSync("git",["rev-parse",headSha+"^"],{cwd:root,encoding:"utf8"}).trim();
    console.warn("Push base commit "+baseSha+" is unavailable; comparing release requests against the pushed commit's first parent "+parent+".");
    return parent;
  } catch {
    console.warn("Push base commit "+baseSha+" is unavailable and the pushed commit has no parent; validating changes from the root commit.");
    return "0".repeat(40);
  }
}

function changedPaths(root,baseSha,headSha) {
  if(!baseSha||!headSha) return [];
  const args=/^0+$/.test(baseSha)
    ? ["diff-tree","--root","--no-commit-id","--name-status","-r","-z",headSha,"--",REQUEST_DIRECTORY]
    : ["diff","--name-status","-z",baseSha,headSha,"--",REQUEST_DIRECTORY];
  const fields=execFileSync("git",args,{cwd:root,encoding:"utf8"}).split("\0").filter(Boolean);
  const added=[];
  for(let i=0;i<fields.length;) {
    const status=fields[i++];
    const paths=status.startsWith("R")||status.startsWith("C")?[fields[i++],fields[i++]]:[fields[i++]];
    const jsonPaths=paths.filter(file=>file?.startsWith(REQUEST_DIRECTORY+"/")&&file.endsWith(".json"));
    if(jsonPaths.length===0) continue;
    if(status!=="A") fail("request JSON files are append-only; found "+status+" for "+jsonPaths.join(", "));
    added.push(...jsonPaths);
  }
  return [...new Set(added)].sort();
}

function validateRequest(root,relativePath) {
  const file=path.join(root,relativePath);
  if(!existsSync(file)) fail("new request is missing from the checked-out tree: "+relativePath);
  let request;
  try { request=readJson(file); } catch(error) { fail("invalid JSON in "+relativePath+": "+error.message); }
  const kind=request.kind??"project";
  const project=kind==="project", capability=kind==="capability";
  if(!project&&!capability) fail("unsupported release kind in "+relativePath);
  const id=project?request.project_id:request.capability_id, version=request.version;
  if(!validId(id)) fail("invalid "+kind+" ID in "+relativePath);
  if(!validVersion(version)) fail("invalid semantic version in "+relativePath);
  const expected=project?id+"-v"+version+".json":"capability-"+id+"-v"+version+".json";
  if(path.basename(relativePath)!==expected) fail("request filename must be "+expected);
  const manifestPath=path.join(root,project?"projects/"+id+"/project.json":"capabilities/"+id+"/capability.json");
  if(!existsSync(manifestPath)) fail("missing release manifest "+manifestPath);
  const manifest=readJson(manifestPath), manifestVersion=project?manifest.current_version:manifest.version;
  if(manifest.id!==id||manifestVersion!==version) fail(kind+" manifest must identify "+id+" at exactly version "+version);
  if(project) {
    const publish=request.publish??false;
    if(typeof publish!=="boolean") fail("publish must be a boolean in "+relativePath);
    if(publish) {
      const portfolio=readJson(path.join(root,"releases/portfolio.json"));
      const matches=(portfolio.projects??[]).filter(item=>item.project_id===id&&item.version===version&&item.tag==="project/"+id+"/v"+version);
      if(matches.length!==1) fail("publish request must select its exact project tag once in releases/portfolio.json");
      for(const field of ["title","summary","category"]) if(typeof manifest[field]!=="string"||!manifest[field].trim()) fail("published project manifest requires non-empty "+field);
    }
  }
  return {kind,id,version};
}

export function validateReleaseRequestChanges({root=process.cwd(),baseSha,headSha}={}) {
  return changedPaths(root,baseSha,headSha).map(file=>({file,...validateRequest(root,file)}));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  const event=process.env.EVENT_NAME;
  let baseSha=event==="pull_request"?process.env.PR_BASE_SHA:process.env.PUSH_BEFORE_SHA;
  const headSha=event==="pull_request"?process.env.PR_HEAD_SHA:process.env.HEAD_SHA;
  if(event==="push") baseSha=resolvePushBaseSha({baseSha,headSha});
  const validated=validateReleaseRequestChanges({baseSha,headSha});
  if(!validated.length) console.log("No new release request files in this change; append-only checks passed.");
  else for(const item of validated) console.log("Validated new "+item.kind+" release request "+item.file);
}
