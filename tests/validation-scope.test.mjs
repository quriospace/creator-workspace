import assert from "node:assert/strict";
import test from "node:test";
import { detectScope } from "../scripts/detect-validation-scope.mjs";

const base = {
  build: false, backend: false, e2e: false, release: false, scripts: false,
  mcp: false, validation: false, routes: false, runtime: false, registry: false,
  production: false, release_tags: false
};
const selected = (files, expected) => assert.deepEqual(detectScope(files), { ...base, ...expected });

test("project, capability, platform and starter source select their owning suites", () => {
  selected(["projects/demo/server/index.ts"], { build: true, e2e: true, registry: true });
  selected(["capabilities/greeting/server/index.ts"], { build: true, e2e: true, registry: true });
  selected(["platform/runtime/router.ts"], { build: true, runtime: true, e2e: true });
  selected(["starter/react-vite/src/App.tsx"], { build: true, e2e: true });
});

test("route implementation and its callers always run route and registry tests", () => {
  for (const file of [
    "scripts/project-routes.mjs",
    "tests/project-routes.test.mjs",
    "scripts/generate-runtime-registry.mjs",
    "scripts/build-site.sh",
    "scripts/validate-preview-artifact.mjs"
  ]) {
    const scope = detectScope([file]);
    assert.equal(scope.routes, true, file);
    if (["scripts/project-routes.mjs", "scripts/generate-runtime-registry.mjs", "scripts/validate-preview-artifact.mjs"].includes(file)) assert.equal(scope.registry, true, file);
  }
});

test("runtime and registry unit suites have direct, non-overlapping triggers", () => {
  selected(["tests/runtime.test.ts"], { runtime: true, build: true, e2e: true });
  selected(["tests/runtime-registry.test.mjs"], { registry: true, build: true });
  selected(["tests/e2e/portfolio.spec.ts"], { e2e: true });
  selected(["playwright.config.ts"], { e2e: true });
});

test("backend and MCP changes select only their owning validation groups", () => {
  selected(["supabase/migrations/example.sql"], { backend: true });
  selected(["scripts/validate-backend.mjs"], { backend: true });
  selected(["tools/remote-playwright-mcp/src/index.ts"], { mcp: true });
});

test("build scripts and syntax-only scripts select appropriate checks", () => {
  selected(["scripts/build-project.mjs"], { build: true, scripts: true });
  selected(["scripts/project-routes.mjs"], { build: true, routes: true, registry: true });
});

test("portfolio selection triggers production build while release requests only create tags", () => {
  selected(["releases/portfolio.json"], { build: true, e2e: true, release: true, registry: true, production: true });
  selected(["releases/requests/demo-v1.0.0.json"], { release: true, release_tags: true });
  selected(["projects/demo/src/App.tsx"], { build: true, e2e: true, registry: true });
  assert.equal(detectScope(["projects/demo/src/App.tsx"]).production, false);
  assert.equal(detectScope(["capabilities/greeting/server/index.ts"]).production, false);
});

test("workflow changes run full validation but never imply production deployment", () => {
  const scope = detectScope([".github/workflows/validate-workspace.yml"]);
  for (const [key, value] of Object.entries(base)) {
    if (key !== "production" && key !== "release_tags") assert.equal(scope[key], true, key);
  }
  assert.equal(scope.production, false);
  assert.equal(scope.release_tags, false);
  selected([".github/workflows/deploy-production.yml"], Object.fromEntries(
    Object.keys(base).filter(key => !["production", "release_tags"].includes(key)).map(key => [key, true])
  ));
});

test("combined changes union their required suites", () => {
  selected(["governance/TESTING.md", "scripts/project-routes.mjs", "supabase/migrations/example.sql"], {
    build: true, backend: true, routes: true, registry: true, scripts: true
  });
});

test("only explicitly documentation-only changes skip validation", () => {
  selected(["README.md", "governance/TESTING.md", "projects/demo/README.md"], {});
  selected(["LICENSE"], {});
});

test("unknown source and configuration paths fail safe to full validation", () => {
  const scope = detectScope(["new-root-config.toml"]);
  for (const [key, value] of Object.entries(base)) {
    if (key !== "production" && key !== "release_tags") assert.equal(scope[key], true, key);
  }
  assert.equal(scope.production, false);
  assert.equal(scope.release_tags, false);
  const unknownTest = detectScope(["tests/new-suite.test.ts"]);
  assert.equal(unknownTest.runtime, true);
  assert.equal(unknownTest.routes, true);
  assert.equal(unknownTest.e2e, true);
});

test("gitignore changes validate build and browser-test output hygiene", () => {
  selected([".gitignore"], { build: true, e2e: true });
});

test("manual full validation selects every validation suite but not deployment actions", () => {
  const scope = detectScope([], { runAll: true });
  for (const key of Object.keys(base)) {
    assert.equal(scope[key], key !== "production" && key !== "release_tags", key);
  }
});
