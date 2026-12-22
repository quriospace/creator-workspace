import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm,symlink} from "node:fs/promises";
import {mkdirSync,writeFileSync} from "node:fs";
import os from "node:os";import path from "node:path";import test from "node:test";
import * as buildApi from "../src/index.mjs";
import {buildApplication,inspectArtifact,inspectSourceDirectory} from "../src/index.mjs";
test("artifact manifest writing remains an internal build helper", () => {
  assert.equal("writeArtifactManifest" in buildApi, false);
});
test("inspects portable output and rejects secret files and symlinks",async()=>{const root=await mkdtemp(path.join(os.tmpdir(),"cw-artifact-")),dist=path.join(root,"dist");try{await mkdir(dist);await writeFile(path.join(dist,"index.html"),"ok");assert.deepEqual((await inspectArtifact(dist,{applicationRoot:root})).files,["index.html"]);await writeFile(path.join(dist,".env.production"),"secret");await assert.rejects(()=>inspectArtifact(dist,{applicationRoot:root}),/prohibited path/);await rm(path.join(dist,".env.production"));await symlink(path.join(root,"outside"),path.join(dist,"linked"));await assert.rejects(()=>inspectArtifact(dist,{applicationRoot:root}),/symbolic links/);}finally{await rm(root,{recursive:true,force:true});}});
test("build passes only declared application config and source revision to app code",async()=>{const root=await mkdtemp(path.join(os.tmpdir(),"cw-build-"));try{
const manifest={name:"@example/app",version:"1.0.0",devDependencies:{"@example/provider":"1.0.0"},creatorWorkspace:{contractVersion:2,id:"example",artifact:{directory:"dist",entry:"index.html"},build:{command:"npm",args:["run","build"],environment:["APP_CONFIG_PUBLIC_URL"]},tests:{local:[],live:{preview:"./live.mjs",production:"./live.mjs"}},deployment:{provider:"@example/provider",profiles:{preview:{configFile:"./preview.jsonc"},production:{configFile:"./wrangler.jsonc"}}}}};
await writeFile(path.join(root,"package.json"),JSON.stringify(manifest));let received;
const result=await buildApplication({applicationDirectory:root,sourceCommit:"abc123",environment:{PATH:process.env.PATH,HOME:process.env.HOME,APP_CONFIG_PUBLIC_URL:"https://public.example",CLOUDFLARE_API_TOKEN:"must-not-pass"},runner:(command,args,options)=>{received={command,args,env:options.env};const dist=path.join(root,"dist");mkdirSync(dist,{recursive:true});writeFileSync(path.join(dist,"index.html"),"ok");return{status:0};}});
assert.equal(received.command,"npm");assert.equal(received.env.APP_CONFIG_PUBLIC_URL,"https://public.example");assert.equal(received.env.SOURCE_COMMIT,"abc123");assert.equal(received.env.CLOUDFLARE_API_TOKEN,undefined);assert.equal(result.status,"success");
}finally{await rm(root,{recursive:true,force:true});}});

test("deployment source inspection rejects symlinked files and nested directories",async()=>{const root=await mkdtemp(path.join(os.tmpdir(),"cw-source-tree-")),source=path.join(root,"worker"),outside=path.join(root,"outside");try{await mkdir(source);await writeFile(outside,"export default {};");await symlink(outside,path.join(source,"linked.mjs"));await assert.rejects(()=>inspectSourceDirectory(source,{applicationRoot:root}),/symbolic links/);}finally{await rm(root,{recursive:true,force:true});}});
