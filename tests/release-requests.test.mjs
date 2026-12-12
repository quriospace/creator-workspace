import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { resolvePushBaseSha, validateReleaseRequestChanges } from "../scripts/validate-release-requests.mjs";
const git=(root,...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8"}).trim();

function fixture(version="1.2.3",withRequest=false) {
  const root=mkdtempSync(path.join(os.tmpdir(),"release-request-validation-"));
  mkdirSync(path.join(root,"projects/sample-project"),{recursive:true});
  mkdirSync(path.join(root,"releases/requests"),{recursive:true});
  writeFileSync(path.join(root,"projects/sample-project/project.json"),JSON.stringify({id:"sample-project",current_version:version,title:"Sample",summary:"Test",category:"learning"},null,2)+"\n");
  writeFileSync(path.join(root,"releases/portfolio.json"),JSON.stringify({schema_version:1,projects:[{project_id:"sample-project",version,tag:"project/sample-project/v"+version}]},null,2)+"\n");
  if(withRequest) writeFileSync(path.join(root,"releases/requests/sample-project-v"+version+".json"),JSON.stringify({kind:"project",project_id:"sample-project",version,publish:true},null,2)+"\n");
  git(root,"init","-q"); git(root,"config","user.name","Release Validation Test"); git(root,"config","user.email","release-validation@example.invalid");
  git(root,"add","."); git(root,"commit","-m","base");
  return {root,base:git(root,"rev-parse","HEAD")};
}
function addRequests(root,requests) {
  for(const request of requests) writeFileSync(path.join(root,"releases/requests",request.name),JSON.stringify(request.value,null,2)+"\n");
  git(root,"add","."); git(root,"commit","-m","add release request");
  return git(root,"rev-parse","HEAD");
}

test("validates an added request against its current manifest and exact portfolio entry",()=>{
  const {root,base}=fixture();
  try {
    const head=addRequests(root,[{name:"sample-project-v1.2.3.json",value:{project_id:"sample-project",version:"1.2.3",publish:true}}]);
    assert.deepEqual(validateReleaseRequestChanges({root,baseSha:base,headSha:head}),[{file:"releases/requests/sample-project-v1.2.3.json",kind:"project",id:"sample-project",version:"1.2.3"}]);
  } finally {rmSync(root,{recursive:true,force:true});}
});

test("fails closed when the push before SHA is missing or unavailable",()=>{
  const {root,base}=fixture();
  try {
    assert.throws(()=>resolvePushBaseSha({root}),/push before SHA is missing/);
    assert.throws(()=>resolvePushBaseSha({root,baseSha:"f".repeat(40)}),/unavailable; refusing to validate an incomplete pushed range/);
    assert.equal(resolvePushBaseSha({root,baseSha:base}),base);
    assert.equal(resolvePushBaseSha({root,baseSha:"0".repeat(40)}),"0".repeat(40));
  } finally {rmSync(root,{recursive:true,force:true});}
});

test("fails closed when an earlier commit in a multi-commit push modifies a release request",()=>{
  const {root,base}=fixture("1.2.3",true);
  try {
    const file=path.join(root,"releases/requests/sample-project-v1.2.3.json");
    const request=JSON.parse(readFileSync(file,"utf8"));
    request.publish=false;
    writeFileSync(file,JSON.stringify(request)+"\\n");
    git(root,"add","."); git(root,"commit","-m","modify release request in first pushed commit");
    writeFileSync(path.join(root,"unrelated.txt"),"unrelated final commit\\n");
    git(root,"add","unrelated.txt"); git(root,"commit","-m","unrelated final pushed commit");
    const head=git(root,"rev-parse","HEAD");
    assert.throws(()=>validateReleaseRequestChanges({root,baseSha:base,headSha:head}),/append-only/);
    assert.throws(()=>resolvePushBaseSha({root,baseSha:"f".repeat(40)}),/unavailable; refusing to validate an incomplete pushed range/);
  } finally {rmSync(root,{recursive:true,force:true});}
});

test("rejects a stale request when two versions are proposed for one manifest",()=>{
  const {root,base}=fixture("0.2.0");
  try {
    const head=addRequests(root,[
      {name:"sample-project-v0.1.0.json",value:{kind:"project",project_id:"sample-project",version:"0.1.0"}},
      {name:"sample-project-v0.2.0.json",value:{kind:"project",project_id:"sample-project",version:"0.2.0",publish:true}}
    ]);
    assert.throws(()=>validateReleaseRequestChanges({root,baseSha:base,headSha:head}),/manifest must identify/);
  } finally {rmSync(root,{recursive:true,force:true});}
});

test("rejects modifications to an existing request",()=>{
  const {root,base}=fixture("1.2.3",true);
  try {
    const file=path.join(root,"releases/requests/sample-project-v1.2.3.json");
    const request=JSON.parse(readFileSync(file,"utf8")); request.publish=false;
    writeFileSync(file,JSON.stringify(request)+"\n"); git(root,"add","."); git(root,"commit","-m","modify request");
    const head=git(root,"rev-parse","HEAD");
    assert.throws(()=>validateReleaseRequestChanges({root,baseSha:base,headSha:head}),/append-only/);
  } finally {rmSync(root,{recursive:true,force:true});}
});

test("rejects deletion of an existing request",()=>{
  const {root,base}=fixture("1.2.3",true);
  try {
    execFileSync("git",["rm","releases/requests/sample-project-v1.2.3.json"],{cwd:root});
    git(root,"commit","-m","delete request"); const head=git(root,"rev-parse","HEAD");
    assert.throws(()=>validateReleaseRequestChanges({root,baseSha:base,headSha:head}),/append-only/);
  } finally {rmSync(root,{recursive:true,force:true});}
});

test("rejects renaming an existing request",()=>{
  const {root,base}=fixture("1.2.3",true);
  try {
    execFileSync("git",["mv","releases/requests/sample-project-v1.2.3.json","releases/requests/sample-project-v1.2.4.json"],{cwd:root});
    git(root,"commit","-m","rename request"); const head=git(root,"rev-parse","HEAD");
    assert.throws(()=>validateReleaseRequestChanges({root,baseSha:base,headSha:head}),/append-only/);
  } finally {rmSync(root,{recursive:true,force:true});}
});
