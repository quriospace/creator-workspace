import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const script=fileURLToPath(new URL("../scripts/create-preview-wrangler-config.mjs",import.meta.url));
const workflow=readFileSync(new URL("../.github/workflows/preview-projects.yml",import.meta.url),"utf8");
function run(env){const cwd=mkdtempSync(path.join(os.tmpdir(),"kit-preview-config-"));try{const result=spawnSync(process.execPath,[script],{cwd,env:{...process.env,...env},encoding:"utf8"});const file=path.join(cwd,"wrangler.preview.jsonc");return {...result,config:result.status===0?JSON.parse(readFileSync(file,"utf8")):null};}finally{rmSync(cwd,{recursive:true,force:true});}}
test("Preview exposes Browser Run for manual ChatGPT sessions while automated smoke remains GitHub-hosted",()=>{const r=run({PR_NUMBER:"42"});assert.equal(r.status,0,r.stderr);const p=r.config.previews;assert.deepEqual(p.browser,{binding:"BROWSER"});assert.equal(p.vars.MCP_ENABLED,"true");assert.equal(p.vars.BROWSER_ENABLED,"true");assert.equal(p.vars.MCP_BROWSER_TOOLS_ENABLED,"true");assert.equal(p.vars.MCP_AUTH_MODE,"none");assert.deepEqual(p.durable_objects.bindings.map(x=>x.class_name),["WorkspaceMCP","BrowserSessionDO","BrowserSessionDirectoryDO"]);assert.ok(workflow.includes("npx playwright test tests/e2e/portfolio-smoke.spec.ts"));assert.ok(!workflow.includes("platform/mcp/scripts/smoke-test.mjs"));assert.ok(!workflow.includes("PREVIEW_BROWSER_PROVIDER"));});
test("invalid PR numbers are rejected",()=>{assert.notEqual(run({PR_NUMBER:"nope"}).status,0);assert.notEqual(run({PR_NUMBER:"0"}).status,0);});
