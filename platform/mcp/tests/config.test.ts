import assert from "node:assert/strict";
import test from "node:test";
import { resolveMcpRuntimeConfig } from "../src/config";
test("MCP and browser tools are disabled by default and bearer is the safe auth default",()=>{
 assert.deepEqual(resolveMcpRuntimeConfig({}),{ok:true,config:{enabled:false,browserEnabled:false,authMode:"bearer"}});
});
test("enables gateway and browser provider independently",()=>{
 assert.deepEqual(resolveMcpRuntimeConfig({MCP_ENABLED:"true",MCP_BROWSER_ENABLED:"true",MCP_AUTH_MODE:"bearer"}),{ok:true,config:{enabled:true,browserEnabled:true,authMode:"bearer"}});
});
test("allows platform-only MCP gateway",()=>{
 assert.deepEqual(resolveMcpRuntimeConfig({MCP_ENABLED:"true"}),{ok:true,config:{enabled:true,browserEnabled:false,authMode:"bearer"}});
});
test("rejects browser tools when the gateway is disabled",()=>{
 assert.equal(resolveMcpRuntimeConfig({MCP_BROWSER_ENABLED:"true"}).ok,false);
});
test("allows explicit Access and anonymous modes",()=>{
 assert.equal(resolveMcpRuntimeConfig({MCP_ENABLED:"true",MCP_AUTH_MODE:"access"}).ok,true);
 assert.equal(resolveMcpRuntimeConfig({MCP_ENABLED:"true",MCP_AUTH_MODE:"none"}).ok,true);
});
test("rejects invalid configuration values",()=>{
 assert.equal(resolveMcpRuntimeConfig({MCP_ENABLED:"yes"}).ok,false);
 assert.equal(resolveMcpRuntimeConfig({MCP_BROWSER_ENABLED:"yes"}).ok,false);
 assert.equal(resolveMcpRuntimeConfig({MCP_AUTH_MODE:"token"}).ok,false);
});
