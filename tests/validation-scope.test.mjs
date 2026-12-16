import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detectScope } from "../scripts/detect-validation-scope.mjs";
const empty = { workspace:false, backend:false, browser:false, release:false, release_tags:false };
const expected = values => ({ ...empty, ...values });
const all = { workspace:true, backend:true, browser:true, release:true };
const cases = [
  ["project source",["projects/demo/src/App.tsx"],{workspace:true,browser:true}],
  ["project Production Worker config",["projects/demo/wrangler.jsonc"],{workspace:true,browser:true}],
  ["project Preview Worker config",["projects/demo/wrangler.preview.jsonc"],{workspace:true,browser:true}],
  ["starter Worker config",["starter/react-vite/wrangler.jsonc"],{workspace:true,browser:true}],
  ["project server",["projects/demo/server/index.ts"],{workspace:true,browser:true}],
  ["project Markdown input",["projects/demo/README.md"],{workspace:true,browser:true}],
  ["capability source",["capabilities/greeting/server/index.ts"],{workspace:true,browser:true}],
  ["capability Markdown input",["capabilities/greeting/README.md"],{workspace:true,browser:true}],
  ["platform runtime",["platform/runtime/router.ts"],{workspace:true,browser:true}],
  ["platform package",["packages/platform/src/deployment/preview.mjs"],{workspace:true}],
  ["Worker entrypoint",["src/project-site-worker.ts"],{workspace:true,browser:true}],
  ["Preview Worker entrypoint",["src/preview-worker.ts"],{workspace:true,browser:true}],
  ["Preview request handler",["src/preview-request-handler.mjs"],{workspace:true,browser:true}],
  ["starter source",["starter/react-vite/src/App.tsx"],{workspace:true,browser:true}],
  ["starter Markdown input",["starter/react-vite/README.md"],{workspace:true,browser:true}],
  ["route implementation",["scripts/project-routes.mjs"],{workspace:true}],
  ["independent project Worker builder",["packages/platform/src/internal/build.mjs","scripts/build-project-worker.mjs"],{workspace:true}],
  ["trusted project Worker artifact validator",["packages/platform/scripts/validate-worker-artifact.mjs"],{workspace:true}],
  ["project Worker config",["packages/platform/tests/project-worker-config.test.mjs"],{workspace:true}],
  ["standalone project Worker entrypoint",["src/project-worker.ts"],{workspace:true,browser:true}],
  ["platform deployment API test",["packages/platform/tests/deployment.test.mjs"],{workspace:true}],
  ["Preview Worker builder",["scripts/build-preview-worker.sh"],{workspace:true}],
  ["route unit test",["tests/project-routes.test.mjs"],{workspace:true}],
  ["Preview config test",["tests/preview-worker-config.test.mjs"],{workspace:true}],
  ["static Preview Wrangler config",["wrangler.preview.jsonc"],{workspace:true}],
  ["route validator",["scripts/validate-preview-artifact.mjs"],{workspace:true}],
  ["site route assembly",["scripts/build-project-site.sh"],{workspace:true}],
  ["canonical output paths",["scripts/build-output-paths.mjs","tests/build-output-paths.test.mjs"],{workspace:true}],
  ["runtime unit test",["tests/runtime.test.ts"],{workspace:true}],
  ["runtime registry implementation",["scripts/generate-runtime-registry.mjs"],{workspace:true}],
  ["runtime schema",["schemas/project.schema.json"],{workspace:true,browser:true}],
  ["runtime registry test",["tests/runtime-registry.test.mjs"],{workspace:true}],
  ["AI Inference contract test",["tests/ai-inference.test.ts"],{workspace:true}],
  ["Learning Assistant test",["tests/learning-assistant.test.ts"],{workspace:true}],
  ["release request validator",["scripts/validate-release-requests.mjs"],{release:true}],
  ["release request tests",["tests/release-requests.test.mjs"],{release:true}],
  ["browser specs",["tests/e2e/portfolio.spec.ts"],{browser:true}],
  ["Playwright config",["playwright.config.ts"],{browser:true}],
  ["Supabase migrations",["supabase/migrations/example.sql"],{backend:true}],
  ["backend validator",["scripts/validate-backend.mjs"],{backend:true}],
  ["Supabase capability",["capabilities/supabase-data/client/index.ts"],{backend:true,workspace:true,browser:true}],
  ["project backend adapter",["projects/demo/src/lib/data.ts"],{backend:true,workspace:true,browser:true}],
  ["kit manifest",["kit/manifest.json"],{workspace:true}],
  ["release tag automation",["scripts/create-release-tags.sh"],{release:true}],
  ["release request",["releases/requests/demo-v1.0.0.json"],{release:true,release_tags:true}],
  ["portfolio selection",["releases/portfolio.json"],{workspace:true,browser:true,release:true}],
  ["ignore rules",[".gitignore"],{workspace:true,browser:true}],
  ["root package config",["package.json"],{...all}]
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
  for(const file of [".github/workflows/validate-workspace.yml",".github/workflows/deploy-preview.yml",".github/workflows/deploy-production.yml",".github/actions/setup-node/action.yml"]) assert.deepEqual(detectScope([file]),expected(all),file);
});
test("unknown source, test, script and configuration paths fail safe",()=>{
  for(const file of ["new-root-config.toml","adapters/new-worker-adapter.ts","tests/new-suite.test.ts","scripts/new-tool.mjs",".github/dependabot.yml","config/runtime.json"]) assert.deepEqual(detectScope([file]),expected(all),file);
});
test("combined changes union selected jobs",()=>{
  assert.deepEqual(detectScope(["governance/TESTING.md","scripts/project-routes.mjs","supabase/migrations/example.sql","releases/requests/demo-v1.0.0.json"]),expected({workspace:true,backend:true,release:true,release_tags:true}));
});
test("runtime changes select workspace and browser validation",()=>{
  for(const file of ["platform/runtime/compose.ts","platform/runtime/contracts.ts","platform/runtime/router.ts"]) {
    assert.deepEqual(detectScope([file]),expected({workspace:true,browser:true}),file);
  }
});
test("manual full validation selects all validation jobs but no deployment action",()=>assert.deepEqual(detectScope([],{runAll:true}),expected(all)));
test("unknown paths cannot erase immutable release-tag selection",()=>{
  assert.deepEqual(detectScope(["releases/requests/demo-v1.0.0.json","config/new-runtime.toml"]),expected({...all,release_tags:true}));
});
test("root dependency lockfiles and Wrangler config select all validation jobs",()=>{
  for(const file of ["package.json","package-lock.json","npm-shrinkwrap.json","pnpm-lock.yaml","yarn.lock","bun.lock","bun.lockb","wrangler.jsonc"]) {
    assert.deepEqual(detectScope([file]),expected(all),file);
  }
});
test("an unavailable push base selects every validation group but never release-tag creation",()=>{
  assert.deepEqual(detectScope([],{runAll:true}),expected({workspace:true,backend:true,browser:true,release:true}));
});
test("the validation workflow preserves the event's original push before SHA",()=>{
  const workflow=readFileSync(new URL("../.github/workflows/validate-workspace.yml",import.meta.url),"utf8");
  assert.match(workflow,/PUSH_BEFORE_SHA:\s*\$\{\{\s*github\.event\.before\s*\}\}/);
  assert.doesNotMatch(workflow,/git rev-parse HEAD\^/);
  assert.doesNotMatch(workflow,/PUSH_BEFORE_SHA\s*=\s*\$\(/);
});
test("draft PRs skip the validation jobs and active PR events still trigger validation",()=>{
  const workflow=readFileSync(new URL("../.github/workflows/validate-workspace.yml",import.meta.url),"utf8");
  const scope=workflow.match(/  scope:\n([\s\S]*?)\n  workspace:/)?.[1] ?? "";
  const draft=workflow.match(/  draft-pr:\n([\s\S]*?)\n  scope:/)?.[1] ?? "";
  const required=workflow.match(/  required:\n([\s\S]*?)\n  create-release-tags:/)?.[1] ?? "";
  assert.match(workflow,/types:\s*\[opened, reopened, ready_for_review, synchronize\]/);
  assert.match(scope,/if:\s*\$\{\{\s*github\.event_name\s*!=\s*'pull_request'\s*\|\|\s*github\.event\.pull_request\.draft\s*==\s*false\s*\}\}/);
  assert.match(draft,/github\.event_name\s*==\s*'pull_request'\s*&&\s*github\.event\.pull_request\.draft\s*==\s*true/);
  assert.match(required,/always\(\)\s*&&\s*\(github\.event_name\s*!=\s*'pull_request'/);
});
