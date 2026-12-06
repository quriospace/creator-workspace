import assert from "node:assert/strict";
import test from "node:test";
import { detectScope } from "../scripts/detect-validation-scope.mjs";
const empty = { workspace:false, backend:false, browser:false, release:false, mcp:false, production:false, release_tags:false };
const expected = values => ({ ...empty, ...values });
const all = { workspace:true, backend:true, browser:true, release:true, mcp:true };
const cases = [
  ["project source",["projects/demo/src/App.tsx"],{workspace:true,browser:true}],
  ["project server",["projects/demo/server/index.ts"],{workspace:true,browser:true}],
  ["project Markdown input",["projects/demo/README.md"],{workspace:true,browser:true}],
  ["capability source",["capabilities/greeting/server/index.ts"],{workspace:true,browser:true}],
  ["capability Markdown input",["capabilities/greeting/README.md"],{workspace:true,browser:true}],
  ["platform runtime",["platform/runtime/router.ts"],{workspace:true,browser:true,mcp:true,production:true}],
  ["browser provider implementation",["platform/browser/provider.ts"],{workspace:true,browser:true,mcp:true,production:true}],
  ["Worker entrypoint",["src/worker.ts"],{workspace:true,browser:true,mcp:true,production:true}],
  ["starter source",["starter/react-vite/src/App.tsx"],{workspace:true,browser:true}],
  ["starter Markdown input",["starter/react-vite/README.md"],{workspace:true,browser:true}],
  ["route implementation",["scripts/project-routes.mjs"],{workspace:true,production:true}],
  ["route unit test",["tests/project-routes.test.mjs"],{workspace:true}],
  ["route validator",["scripts/validate-preview-artifact.mjs"],{workspace:true}],
  ["site route assembly",["scripts/build-site.sh"],{workspace:true,production:true}],
  ["runtime unit test",["tests/runtime.test.ts"],{workspace:true}],
  ["runtime registry implementation",["scripts/generate-runtime-registry.mjs"],{workspace:true,production:true}],
  ["runtime schema",["schemas/project.schema.json"],{workspace:true,browser:true,production:true}],
  ["runtime registry test",["tests/runtime-registry.test.mjs"],{workspace:true}],
  ["release request validator",["scripts/validate-release-requests.mjs"],{release:true}],
  ["release request tests",["tests/release-requests.test.mjs"],{release:true}],
  ["browser specs",["tests/e2e/portfolio.spec.ts"],{browser:true}],
  ["Playwright config",["playwright.config.ts"],{browser:true}],
  ["Supabase migrations",["supabase/migrations/example.sql"],{backend:true}],
  ["backend validator",["scripts/validate-backend.mjs"],{backend:true}],
  ["Supabase capability",["capabilities/supabase-data/client/index.ts"],{backend:true,workspace:true,browser:true}],
  ["project backend adapter",["projects/demo/src/lib/data.ts"],{backend:true,workspace:true,browser:true}],
  ["workspace MCP implementation",["platform/mcp/src/index.ts"],{workspace:true,browser:true,mcp:true,production:true}],
  ["remote MCP manifest",["kit/manifest.json"],{mcp:true}],
  ["release tag automation",["scripts/create-release-tags.sh"],{release:true}],
  ["release request",["releases/requests/demo-v1.0.0.json"],{release:true,release_tags:true}],
  ["portfolio selection",["releases/portfolio.json"],{workspace:true,browser:true,release:true,production:true}],
  ["ignore rules",[".gitignore"],{workspace:true,browser:true}],
  ["root package config",["package.json"],{...all,production:true}]
];
for (const [name,files,scopes] of cases) test("scope mapping: "+name,()=>assert.deepEqual(detectScope(files),expected(scopes)));
test("known documentation-only changes select no application jobs",()=>{
  assert.deepEqual(detectScope(["README.md","AGENTS.md","governance/TESTING.md","docs/architecture.md","releases/requests/README.md","LICENSE","NOTICE.txt"]),empty);
});
test("documentation mixed with code selects all affected jobs",()=>{
  assert.deepEqual(detectScope(["governance/TESTING.md","projects/demo/src/App.tsx","supabase/migrations/001.sql"]),expected({workspace:true,backend:true,browser:true}));
});
test("Markdown outside known documentation locations fails safe",()=>assert.deepEqual(detectScope(["content/about.md"]),expected(all)));
test("workflow changes select every validation job but never deployment actions",()=>{
  for(const file of [".github/workflows/validate-workspace.yml",".github/workflows/preview-projects.yml",".github/workflows/deploy-production.yml",".github/actions/setup-node/action.yml"]) assert.deepEqual(detectScope([file]),expected(all),file);
});
test("unknown source, test, script and configuration paths fail safe",()=>{
  for(const file of ["new-root-config.toml","adapters/new-worker-adapter.ts","tests/new-suite.test.ts","scripts/new-tool.mjs",".github/dependabot.yml","config/runtime.json"]) assert.deepEqual(detectScope([file]),expected(all),file);
});
test("combined changes union selected jobs",()=>{
  assert.deepEqual(detectScope(["governance/TESTING.md","scripts/project-routes.mjs","supabase/migrations/example.sql","releases/requests/demo-v1.0.0.json","tools/remote-playwright-mcp/src/index.ts"]),expected({workspace:true,backend:true,release:true,mcp:true,production:true,release_tags:true}));
});
test("validation selection is independent from Production and release-tag decisions",()=>{
  for(const file of ["projects/demo/src/App.tsx","capabilities/greeting/server/index.ts","starter/react-vite/src/App.tsx"]) assert.equal(detectScope([file]).production,false,file);
  for(const file of ["platform/runtime/router.ts","src/worker.ts","schemas/project.schema.json","scripts/build-site.sh","scripts/generate-runtime-registry.mjs"]) assert.equal(detectScope([file]).production,true,file);
  assert.equal(detectScope(["releases/requests/demo-v1.0.0.json"]).production,false);
  assert.equal(detectScope(["releases/portfolio.json"]).production,true);
});
test("runtime changes select MCP validation when the implementation is present",()=>{
  for(const file of ["platform/runtime/compose.ts","platform/runtime/contracts.ts","platform/runtime/router.ts"]) {
    assert.deepEqual(detectScope([file],{mcpSourcePresent:true}),expected({workspace:true,browser:true,mcp:true,production:true}),file);
  }
});
test("runtime changes skip MCP validation when the implementation is absent",()=>{
  for(const file of ["platform/runtime/compose.ts","platform/runtime/contracts.ts","platform/runtime/router.ts"]) {
    assert.deepEqual(detectScope([file],{mcpSourcePresent:false}),expected({workspace:true,browser:true,production:true}),file);
  }
});

test("manual full validation selects all validation jobs but no deployment action",()=>assert.deepEqual(detectScope([],{runAll:true}),expected(all)));
test("combined unknown paths cannot erase Production or immutable release-tag selection",()=>{
  assert.deepEqual(detectScope(["releases/requests/demo-v1.0.0.json","config/new-runtime.toml"]),expected({workspace:true,backend:true,browser:true,release:true,mcp:true,release_tags:true}));
  assert.deepEqual(detectScope(["releases/portfolio.json",".github/workflows/deploy-production.yml"]),expected({workspace:true,backend:true,browser:true,release:true,mcp:true,production:true}));
});

test("root dependency lockfiles and Wrangler config select Production as well as validation",()=>{
  for(const file of ["package-lock.json","npm-shrinkwrap.json","pnpm-lock.yaml","yarn.lock","bun.lock","bun.lockb","wrangler.jsonc"]) {
    assert.deepEqual(detectScope([file]),expected({...all,production:true}),file);
  }
});

test("workflow-only PRs without the workspace MCP implementation skip MCP validation",()=>{
  assert.deepEqual(
    detectScope([".github/workflows/validate-workspace.yml"],{mcpSourcePresent:false}),
    expected({workspace:true,backend:true,browser:true,release:true})
  );
});
test("workflow changes retain MCP validation when the workspace implementation exists",()=>{
  assert.deepEqual(
    detectScope([".github/workflows/validate-workspace.yml"],{mcpSourcePresent:true}),
    expected(all)
  );
});
test("full validation skips the unavailable MCP job before the implementation is present",()=>{
  assert.deepEqual(
    detectScope([],{runAll:true,mcpSourcePresent:false}),
    expected({workspace:true,backend:true,browser:true,release:true})
  );
});

test("Worker entrypoint changes skip MCP validation when the implementation is absent",()=>{
  assert.deepEqual(
    detectScope(["src/worker.ts"],{mcpSourcePresent:false}),
    expected({workspace:true,browser:true,production:true})
  );
});
