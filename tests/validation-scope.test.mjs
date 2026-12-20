import assert from "node:assert/strict";
import test from "node:test";
import { detectScope } from "../scripts/detect-validation-scope.mjs";
const empty = { workspace:false, backend:false, browser:false, release:false };
const expected = values => ({ ...empty, ...values });
const all = { workspace:true, backend:true, browser:true, release:true };
const cases = [
  ["project source",["projects/demo/src/App.tsx"],{workspace:true,browser:true}],
  ["project server",["projects/demo/server/index.ts"],{workspace:true,browser:true}],
  ["project Markdown input",["projects/demo/README.md"],{workspace:true,browser:true}],
  ["capability source",["capabilities/greeting/server/index.ts"],{workspace:true,browser:true}],
  ["capability Markdown input",["capabilities/greeting/README.md"],{workspace:true,browser:true}],
  ["platform runtime",["platform/runtime/router.ts"],{workspace:true,browser:true}],
  ["Worker entrypoint",["src/worker.ts"],{workspace:true,browser:true}],
  ["Preview Worker entrypoint",["src/preview-worker.ts"],{workspace:true,browser:true}],
  ["Preview Worker router",["src/preview-worker-router.mjs"],{workspace:true,browser:true}],
  ["starter source",["starter/react-vite/src/App.tsx"],{workspace:true,browser:true}],
  ["starter Markdown input",["starter/react-vite/README.md"],{workspace:true,browser:true}],
  ["route implementation",["scripts/project-routes.mjs"],{workspace:true}],
  ["Preview Worker builder",["scripts/build-preview-worker.sh"],{workspace:true}],
  ["route unit test",["tests/project-routes.test.mjs"],{workspace:true}],
  ["Preview config test",["tests/preview-worker-config.test.mjs"],{workspace:true}],
  ["Preview revision guard test",["tests/preview-revision-guard.test.mjs"],{workspace:true}],
  ["static Preview Wrangler config",["wrangler.preview.jsonc"],{workspace:true}],
  ["route validator",["scripts/validate-preview-artifact.mjs"],{workspace:true}],
  ["site route assembly",["scripts/build-site.sh"],{workspace:true}],
  ["runtime unit test",["tests/runtime.test.ts"],{workspace:true}],
  ["Turnstile runtime test",["tests/turnstile.test.ts"],{workspace:true}],
  ["Supabase data runtime test",["tests/supabase-data.test.ts"],{workspace:true}],
  ["Preview Worker router test",["tests/preview-worker-router.test.mjs"],{workspace:true}],
  ["Preview OAuth scope test",["tests/preview-mcp-oauth-scope.test.mjs"],{workspace:true}],
  ["Preview OAuth Turnstile test",["tests/preview-mcp-oauth-turnstile.test.mjs"],{workspace:true}],
  ["deployment policy test",["tests/deployment-policy.test.mjs"],{workspace:true}],
  ["repository governance test",["tests/governance.test.mjs"],{workspace:true}],
  ["runtime registry implementation",["scripts/generate-runtime-registry.mjs"],{workspace:true}],
  ["runtime schema",["schemas/project.schema.json"],{workspace:true,browser:true}],
  ["runtime registry test",["tests/runtime-registry.test.mjs"],{workspace:true}],
  ["AI Inference contract test",["tests/ai-inference.test.ts"],{workspace:true}],
  ["Learning Assistant test",["tests/learning-assistant.test.ts"],{workspace:true}],
  ["release request validator",["scripts/validate-release-requests.mjs"],{release:true}],
  ["release request tests",["tests/release-requests.test.mjs"],{release:true}],
  ["browser specs",["tests/e2e/portfolio.spec.ts"],{browser:true}],
  ["Preview security smoke spec",["tests/e2e/preview-security.spec.ts"],{browser:true}],
  ["Playwright config",["playwright.config.ts"],{browser:true}],
  ["Supabase migrations",["supabase/migrations/example.sql"],{backend:true}],
  ["backend validator",["scripts/validate-backend.mjs"],{backend:true}],
  ["Supabase capability",["capabilities/supabase-data/client/index.ts"],{backend:true,workspace:true,browser:true}],
  ["project backend adapter",["projects/demo/src/lib/data.ts"],{backend:true,workspace:true,browser:true}],
  ["kit manifest",["kit/manifest.json"],{workspace:true}],
  ["release tag automation",["scripts/create-release-tags.sh"],{release:true}],
  ["release request",["releases/requests/demo-v1.0.0.json"],{release:true}],
  ["portfolio selection",["releases/portfolio.json"],{workspace:true,browser:true,release:true}],
  ["ignore rules",[".gitignore"],{workspace:true,browser:true}],
  ["root package config",["package.json"],{...all}]
];
for (const [name,files,scopes] of cases) test("scope mapping: "+name,()=>assert.deepEqual(detectScope(files),expected(scopes)));
test("workflow policy behavior tests select workspace validation",()=>{
  assert.deepEqual(detectScope(["tests/workflow-policy-behavior.test.mjs"]),expected({workspace:true}));
});
test("known documentation-only changes select no application jobs",()=>{
  assert.deepEqual(detectScope(["README.md","AGENTS.md","governance/TESTING.md","docs/architecture.md","releases/requests/README.md","LICENSE","NOTICE.txt"]),empty);
});
test("documentation mixed with code selects all affected jobs",()=>{
  assert.deepEqual(detectScope(["governance/TESTING.md","projects/demo/src/App.tsx","supabase/migrations/001.sql"]),expected({workspace:true,backend:true,browser:true}));
});
test("Markdown outside known documentation locations fails safe",()=>assert.deepEqual(detectScope(["content/about.md"]),expected(all)));
test("workflow changes select every validation job but never deployment actions",()=>{
  for(const file of [".github/workflows/validate-workspace.yml",".github/workflows/deploy-preview.yml",".github/workflows/deploy-production.yml",".github/workflows/cleanup-preview.yml",".github/workflows/create-release-tags.yml",".github/actions/setup-node/action.yml"]) assert.deepEqual(detectScope([file]),expected(all),file);
});
test("unknown source, test, script and configuration paths fail safe",()=>{
  for(const file of ["new-root-config.toml","adapters/new-worker-adapter.ts","tests/new-suite.test.ts","scripts/new-tool.mjs",".github/dependabot.yml","config/runtime.json"]) assert.deepEqual(detectScope([file]),expected(all),file);
});
test("combined changes union selected jobs",()=>{
  assert.deepEqual(detectScope(["governance/TESTING.md","scripts/project-routes.mjs","supabase/migrations/example.sql","releases/requests/demo-v1.0.0.json"]),expected({workspace:true,backend:true,release:true}));
});
test("runtime changes select workspace and browser validation",()=>{
  for(const file of ["platform/runtime/compose.ts","platform/runtime/contracts.ts","platform/runtime/router.ts"]) {
    assert.deepEqual(detectScope([file]),expected({workspace:true,browser:true}),file);
  }
});
test("manual full validation selects all validation jobs but no deployment action",()=>assert.deepEqual(detectScope([],{runAll:true}),expected(all)));
test("unknown paths cannot erase release-request validation selection",()=>{
  assert.deepEqual(detectScope(["releases/requests/demo-v1.0.0.json","config/new-runtime.toml"]),expected(all));
});
test("root dependency lockfiles and Wrangler config select all validation jobs",()=>{
  for(const file of ["package.json","package-lock.json","npm-shrinkwrap.json","pnpm-lock.yaml","yarn.lock","bun.lock","bun.lockb","wrangler.jsonc"]) {
    assert.deepEqual(detectScope([file]),expected(all),file);
  }
});

test("path normalization treats equivalent repository paths identically", () => {
  const expectedScope = expected({ workspace: true, browser: true });
  assert.deepEqual(detectScope(["projects/demo/src/App.tsx"]), expectedScope);
  assert.deepEqual(detectScope(["./projects\\demo\\src\\App.tsx"]), expectedScope);
});

test("local maintainer tooling does not trigger kit validation", () => {
  assert.deepEqual(detectScope(["tools/local/git/apply-pr-changes.sh", "tools/local/git/README.md"]), empty);
});
