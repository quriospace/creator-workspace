import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
const source=readFileSync(new URL("../.github/workflows/deploy-preview.yml",import.meta.url),"utf8");
function extract(){const start=source.indexOf("function assertValidatedRevision(");assert.notEqual(start,-1);const open=source.indexOf("{",start);let depth=0;for(let i=open;i<source.length;i++){if(source[i]==="{")depth++;if(source[i]==="}"){depth--;if(depth===0)return source.slice(start,i+1);}}assert.fail("unterminated guard");}
const guard=vm.runInNewContext("("+extract()+")"),head="a".repeat(40),base="b".repeat(40);
test("Preview revision guard accepts only matching validated HEAD and base",()=>{assert.doesNotThrow(()=>guard(head,head,base,base));assert.throws(()=>guard(head,"c".repeat(40),base,base),/HEAD or base changed/);assert.throws(()=>guard(head,head,base,"d".repeat(40)),/HEAD or base changed/);});
test("Preview wires validation outputs into the pre-checkout guard and deployment freshness check",()=>{assert.match(source,/VALIDATED_HEAD_SHA: \$\{\{ needs\.validation\.outputs\.validated_head_sha \}\}/);assert.match(source,/VALIDATED_BASE_SHA: \$\{\{ needs\.validation\.outputs\.validated_base_sha \}\}/);assert.match(source,/assertValidatedRevision\(process\.env\.VALIDATED_HEAD_SHA, pr\.head\.sha, process\.env\.VALIDATED_BASE_SHA, pr\.base\.sha\)/);assert.match(source,/EXPECTED_HEAD_SHA: \$\{\{ needs\.build\.outputs\.head_sha \}\}/);assert.match(source,/EXPECTED_BASE_SHA: \$\{\{ needs\.build\.outputs\.base_sha \}\}/);assert.match(source,/pr\.base\.sha !== process\.env\.EXPECTED_BASE_SHA/);});
