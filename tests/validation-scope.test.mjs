import assert from "node:assert/strict";
import test from "node:test";
import { detectScope } from "../scripts/detect-validation-scope.mjs";

const none = {
  build: false,
  backend: false,
  e2e: false,
  release: false,
  scripts: false,
  mcp: false,
  validation: false,
};

test("PR #9 changed-file set selects MCP and focused validation only", () => {
  const pr9Files = [
    ".github/workflows/deploy-remote-playwright-mcp.yml",
    ".github/workflows/validate-workspace.yml",
    "governance/PLAYWRIGHT.md",
    "kit/manifest.json",
    "tools/remote-playwright-mcp/README.md",
    "tools/remote-playwright-mcp/package.json",
    "tools/remote-playwright-mcp/scripts/smoke-test.mjs",
    "tools/remote-playwright-mcp/src/access.ts",
    "tools/remote-playwright-mcp/src/bearer.ts",
    "tools/remote-playwright-mcp/src/config.ts",
    "tools/remote-playwright-mcp/src/env.d.ts",
    "tools/remote-playwright-mcp/src/index.ts",
    "tools/remote-playwright-mcp/tests/access.test.ts",
    "tools/remote-playwright-mcp/tests/bearer.test.ts",
    "tools/remote-playwright-mcp/tests/config.test.ts",
    "tools/remote-playwright-mcp/tsconfig.json",
    "tools/remote-playwright-mcp/wrangler.jsonc",
  ];
  assert.deepEqual(detectScope(pr9Files), {
    ...none,
    mcp: true,
    validation: true,
  });
});

test("validation workflow changes select only validation checks", () => {
  assert.deepEqual(detectScope([".github/workflows/validate-workspace.yml"]), {
    ...none,
    validation: true,
  });
});

test("MCP-only changes select MCP checks without workspace suites", () => {
  assert.deepEqual(detectScope([
    "tools/remote-playwright-mcp/src/index.ts",
    ".github/workflows/deploy-remote-playwright-mcp.yml",
    "kit/manifest.json",
  ]), { ...none, mcp: true });
});

test("project source changes retain build and browser E2E coverage", () => {
  assert.deepEqual(detectScope(["projects/demo/src/App.tsx"]), {
    ...none,
    build: true,
    e2e: true,
  });
});

test("Supabase changes select backend contract validation", () => {
  assert.deepEqual(detectScope(["supabase/migrations/001_init.sql"]), {
    ...none,
    backend: true,
  });
});

test("release changes select release automation and workspace consistency", () => {
  assert.deepEqual(detectScope(["releases/requests/demo-v1.0.0.json"]), {
    ...none,
    release: true,
  });
});

test("ordinary script changes retain script checks", () => {
  assert.deepEqual(detectScope(["scripts/write-creator-profile.mjs"]), {
    ...none,
    scripts: true,
  });
});

test("validation detector and its tests do not select unrelated script checks", () => {
  assert.deepEqual(detectScope([
    "scripts/detect-validation-scope.mjs",
    "tests/validation-scope.test.mjs",
  ]), { ...none, validation: true });
});

test("documentation-only changes select no test groups", () => {
  assert.deepEqual(detectScope(["governance/PLAYWRIGHT.md"]), none);
});

test("explicit manual validation selects every group", () => {
  assert.deepEqual(detectScope([], { runAll: true }), {
    build: true,
    backend: true,
    e2e: true,
    release: true,
    scripts: true,
    mcp: true,
    validation: true,
  });
});
