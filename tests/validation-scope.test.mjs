import assert from "node:assert/strict";
import test from "node:test";
import { detectScope } from "../scripts/detect-validation-scope.mjs";

const base = {
  build: false, backend: false, e2e: false, release: false, scripts: false,
  mcp: false, validation: false, routes: false, runtime: false, registry: false,
  production: false, release_tags: false
};
const expected = values => ({ ...base, ...values });

const mappingCases = [
  ["project source", ["projects/demo/server/index.ts"], { build: true, e2e: true, registry: true }],
  ["capability source", ["capabilities/greeting/server/index.ts"], { build: true, e2e: true, registry: true }],
  ["platform runtime", ["platform/runtime/router.ts"], { build: true, runtime: true, e2e: true }],
  ["Worker entrypoint", ["src/worker.ts"], { build: true, runtime: true, e2e: true }],
  ["starter source", ["starter/react-vite/src/App.tsx"], { build: true, e2e: true }],
  ["route implementation", ["scripts/project-routes.mjs"], { build: true, scripts: true, routes: true, registry: true }],
  ["route unit test", ["tests/project-routes.test.mjs"], { routes: true }],
  ["route validation caller", ["scripts/validate-preview-artifact.mjs"], { build: true, scripts: true, routes: true }],
  ["site route assembly", ["scripts/build-site.sh"], { build: true, scripts: true, routes: true }],
  ["runtime unit test", ["tests/runtime.test.ts"], { build: true, runtime: true, e2e: true }],
  ["runtime registry implementation", ["scripts/generate-runtime-registry.mjs"], { build: true, scripts: true, routes: true, registry: true }],
  ["runtime registry unit test", ["tests/runtime-registry.test.mjs"], { registry: true }],
  ["browser specs", ["tests/e2e/portfolio.spec.ts"], { e2e: true }],
  ["Playwright configuration", ["playwright.config.ts"], { e2e: true }],
  ["Supabase migrations", ["supabase/migrations/example.sql"], { backend: true }],
  ["backend validator", ["scripts/validate-backend.mjs"], { backend: true, scripts: true }],
  ["Supabase capability", ["capabilities/supabase-data/client/index.ts"], { backend: true, build: true, e2e: true, registry: true }],
  ["remote MCP service", ["tools/remote-playwright-mcp/src/index.ts"], { mcp: true }],
  ["release request", ["releases/requests/demo-v1.0.0.json"], { release: true, release_tags: true }],
  ["portfolio selection", ["releases/portfolio.json"], { build: true, e2e: true, release: true, registry: true, production: true }],
  ["ignore rules", [".gitignore"], { build: true, e2e: true }],
  ["root package configuration", ["package.json"], Object.fromEntries(Object.keys(base).filter(key => !["production", "release_tags"].includes(key)).map(key => [key, true]))]
];

for (const [name, files, scopes] of mappingCases) {
  test("scope mapping: " + name, () => assert.deepEqual(detectScope(files), expected(scopes)));
}

test("workflow changes run full validation without selecting Production", () => {
  const allValidation = Object.fromEntries(
    Object.keys(base).filter(key => !["production", "release_tags"].includes(key)).map(key => [key, true])
  );
  assert.deepEqual(detectScope([".github/workflows/validate-workspace.yml"]), expected(allValidation));
  assert.deepEqual(detectScope([".github/workflows/deploy-production.yml"]), expected(allValidation));
});

test("combined changes union their required suites and ignore documentation", () => {
  assert.deepEqual(detectScope([
    "governance/TESTING.md",
    "scripts/project-routes.mjs",
    "supabase/migrations/example.sql",
    "releases/requests/demo-v1.0.0.json"
  ]), expected({
    build: true, backend: true, release: true, scripts: true, routes: true,
    registry: true, release_tags: true
  }));
});

test("only allowlisted documentation files skip validation", () => {
  assert.deepEqual(detectScope(["README.md", "governance/TESTING.md", "projects/demo/README.md", "LICENSE"]), base);
});

test("unknown source, test and configuration paths fail safe to full validation", () => {
  const allValidation = Object.fromEntries(
    Object.keys(base).filter(key => !["production", "release_tags"].includes(key)).map(key => [key, true])
  );
  for (const file of ["new-root-config.toml", "src/new-worker-adapter.ts", "tests/new-suite.test.ts", "scripts/new-tool.mjs", ".github/dependabot.yml"]) {
    assert.deepEqual(detectScope([file]), expected(allValidation), file);
  }
});

test("source validation does not imply a Production release", () => {
  for (const file of [
    "projects/demo/src/App.tsx",
    "capabilities/greeting/server/index.ts",
    "platform/runtime/router.ts",
    "starter/react-vite/src/App.tsx",
    "new-root-config.toml"
  ]) assert.equal(detectScope([file]).production, false, file);
  assert.equal(detectScope(["releases/portfolio.json"]).production, true);
});

test("manual full validation selects every validation suite but no deployment action", () => {
  const scope = detectScope([], { runAll: true });
  const allValidation = Object.fromEntries(
    Object.keys(base).filter(key => !["production", "release_tags"].includes(key)).map(key => [key, true])
  );
  assert.deepEqual(scope, expected(allValidation));
});
