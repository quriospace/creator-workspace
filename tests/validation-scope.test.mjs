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
  ai: false,
  validation: false,
  production: false,
  release_tags: false,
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
  assert.deepEqual(detectScope(pr9Files), { ...none, mcp: true, validation: true });
});

test("each deployment workflow change selects syntax and scope self-validation only", () => {
  for (const file of [
    ".github/workflows/validate-workspace.yml",
    ".github/workflows/preview-projects.yml",
    ".github/workflows/deploy-production.yml",
  ]) {
    assert.deepEqual(detectScope([file]), { ...none, validation: true });
  }
});

test("MCP-only changes select MCP checks without workspace suites", () => {
  assert.deepEqual(detectScope([
    "tools/remote-playwright-mcp/src/index.ts",
    ".github/workflows/deploy-remote-playwright-mcp.yml",
    "kit/manifest.json",
  ]), { ...none, mcp: true });
});

test("project source changes retain build and browser E2E coverage but do not deploy production", () => {
  assert.deepEqual(detectScope(["projects/demo/src/App.tsx"]), {
    ...none,
    build: true,
    e2e: true,
  });
});

test("published site inputs select production deployment", () => {
  for (const file of [
    "index.html",
    "assets/site.css",
    "content/about.md",
    "images/avatar.png",
    "shared/navigation.js",
    "portfolio/portfolio.json",
    "creator/profile.defaults.json",
    "package.json",
    "wrangler.jsonc",
    "scripts/build-worker-assets.sh",
    "scripts/write-creator-profile.mjs",
  ]) {
    assert.equal(detectScope([file]).production, true, file);
  }
});

test("new release requests create immutable tags and trigger production publication", () => {
  assert.deepEqual(detectScope(["releases/requests/demo-v1.0.0.json"]), {
    ...none,
    release: true,
    production: true,
    release_tags: true,
  });
});

test("Supabase changes select backend contract validation", () => {
  assert.deepEqual(detectScope(["supabase/migrations/001_init.sql"]), {
    ...none,
    backend: true,
  });
});

test("production profile writer changes select script validation and production deployment", () => {
  assert.deepEqual(detectScope(["scripts/write-creator-profile.mjs"]), {
    ...none,
    scripts: true,
    production: true,
  });
});

test("non-production script changes do not trigger production deployment", () => {
  assert.deepEqual(detectScope(["scripts/validate-backend.mjs"]), {
    ...none,
    backend: true,
    scripts: true,
  });
});

test("validation detector and its tests do not select unrelated script checks", () => {
  assert.deepEqual(detectScope([
    "scripts/detect-validation-scope.mjs",
    "tests/validation-scope.test.mjs",
  ]), { ...none, validation: true });
});

test("documentation-only changes select no test or deployment groups", () => {
  assert.deepEqual(detectScope(["governance/PLAYWRIGHT.md"]), none);
});

test("explicit manual validation selects every test and deployment scope", () => {
  assert.deepEqual(detectScope([], { runAll: true }), {
    build: true,
    backend: true,
    e2e: true,
    release: true,
    scripts: true,
    mcp: true,
    ai: true,
    validation: true,
    production: true,
    release_tags: true,
  });
});


test("Kit AI Worker changes select AI checks and production deployment", () => {
  assert.deepEqual(detectScope([
    "src/worker.js",
    "tests/ai-worker.test.mjs",
    "starter/react-vite/src/lib/kit-ai.ts",
  ]), {
    ...none,
    ai: true,
    build: true,
    production: true,
  });
});
