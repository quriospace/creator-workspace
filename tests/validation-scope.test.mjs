import assert from "node:assert/strict";
import test from "node:test";
import { detectScope } from "../scripts/detect-validation-scope.mjs";

const empty = {
  workspace: false, backend: false, browser: false, release: false, mcp: false,
  production: false, release_tags: false
};
const expected = values => ({ ...empty, ...values });
const all = { workspace: true, backend: true, browser: true, release: true, mcp: true };

const cases = [
  ["project source", ["projects/demo/src/App.tsx"], { workspace: true, browser: true }],
  ["project server", ["projects/demo/server/index.ts"], { workspace: true, browser: true }],
  ["capability source", ["capabilities/greeting/server/index.ts"], { workspace: true, browser: true }],
  ["platform runtime", ["platform/runtime/router.ts"], { workspace: true, browser: true }],
  ["Worker entrypoint", ["src/worker.ts"], { workspace: true, browser: true }],
  ["starter source", ["starter/react-vite/src/App.tsx"], { workspace: true, browser: true }],
  ["route implementation", ["scripts/project-routes.mjs"], { workspace: true }],
  ["route unit test", ["tests/project-routes.test.mjs"], { workspace: true }],
  ["route validation caller", ["scripts/validate-preview-artifact.mjs"], { workspace: true }],
  ["site route assembly", ["scripts/build-site.sh"], { workspace: true }],
  ["runtime unit test", ["tests/runtime.test.ts"], { workspace: true }],
  ["runtime registry implementation", ["scripts/generate-runtime-registry.mjs"], { workspace: true }],
  ["runtime registry unit test", ["tests/runtime-registry.test.mjs"], { workspace: true }],
  ["scope detector and tests", ["scripts/detect-validation-scope.mjs", "tests/validation-scope.test.mjs"], { workspace: true }],
  ["browser specs", ["tests/e2e/portfolio.spec.ts"], { browser: true }],
  ["Playwright configuration", ["playwright.config.ts"], { browser: true }],
  ["Supabase migrations", ["supabase/migrations/example.sql"], { backend: true }],
  ["backend validator", ["scripts/validate-backend.mjs"], { backend: true }],
  ["Supabase capability", ["capabilities/supabase-data/client/index.ts"], { backend: true, workspace: true, browser: true }],
  ["project backend adapter", ["projects/demo/src/lib/data.ts"], { backend: true, workspace: true, browser: true }],
  ["remote MCP service", ["tools/remote-playwright-mcp/src/index.ts"], { mcp: true }],
  ["remote MCP manifest", ["kit/manifest.json"], { mcp: true }],
  ["release tag automation", ["scripts/create-release-tags.sh"], { release: true }],
  ["release request", ["releases/requests/demo-v1.0.0.json"], { release: true, release_tags: true }],
  ["portfolio selection", ["releases/portfolio.json"], { workspace: true, browser: true, release: true, production: true }],
  ["ignore rules", [".gitignore"], { workspace: true, browser: true }],
  ["root package configuration", ["package.json"], all]
];

for (const [name, files, scopes] of cases) {
  test("scope mapping: " + name, () => assert.deepEqual(detectScope(files), expected(scopes)));
}

test("documentation-only changes naturally select no application jobs", () => {
  assert.deepEqual(detectScope([
    "README.md", "governance/TESTING.md", "projects/demo/README.md",
    "docs/architecture.md", "LICENSE", "NOTICE.txt"
  ]), empty);
});

test("documentation mixed with code still selects all affected jobs", () => {
  assert.deepEqual(detectScope([
    "governance/TESTING.md", "projects/demo/src/App.tsx", "supabase/migrations/001.sql"
  ]), expected({ workspace: true, backend: true, browser: true }));
});

test("workflow changes select every validation job but never deployment actions", () => {
  for (const file of [
    ".github/workflows/validate-workspace.yml",
    ".github/workflows/preview-projects.yml",
    ".github/workflows/deploy-production.yml",
    ".github/actions/setup-node/action.yml"
  ]) assert.deepEqual(detectScope([file]), expected(all), file);
});

test("unknown source, test, script and configuration paths fail safe", () => {
  for (const file of [
    "new-root-config.toml", "adapters/new-worker-adapter.ts", "tests/new-suite.test.ts",
    "scripts/new-tool.mjs", ".github/dependabot.yml", "config/runtime.json"
  ]) assert.deepEqual(detectScope([file]), expected(all), file);
});

test("combined changes union their selected jobs", () => {
  assert.deepEqual(detectScope([
    "governance/TESTING.md", "scripts/project-routes.mjs",
    "supabase/migrations/example.sql", "releases/requests/demo-v1.0.0.json",
    "tools/remote-playwright-mcp/src/index.ts"
  ]), expected({ workspace: true, backend: true, release: true, mcp: true, release_tags: true }));
});

test("validation selection is independent from Production and release-tag decisions", () => {
  for (const file of [
    "projects/demo/src/App.tsx", "capabilities/greeting/server/index.ts",
    "platform/runtime/router.ts", "new-root-config.toml"
  ]) assert.equal(detectScope([file]).production, false, file);
  assert.equal(detectScope(["releases/requests/demo-v1.0.0.json"]).production, false);
  assert.equal(detectScope(["releases/portfolio.json"]).production, true);
});

test("manual full validation selects all validation jobs but no deployment action", () => {
  assert.deepEqual(detectScope([], { runAll: true }), expected(all));
});
