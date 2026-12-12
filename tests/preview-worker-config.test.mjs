import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/create-preview-wrangler-config.mjs", import.meta.url));
const workflow = readFileSync(new URL("../.github/workflows/preview-projects.yml", import.meta.url), "utf8");
const runtimeBuild = readFileSync(new URL("../scripts/build-runtime.sh", import.meta.url), "utf8");
const previewWorker = readFileSync(new URL("../src/preview-worker.ts", import.meta.url), "utf8");
const appWorker = readFileSync(new URL("../src/worker.ts", import.meta.url), "utf8");
const localBrowserBuild = readFileSync(new URL("../scripts/build-test-site.sh", import.meta.url), "utf8");
const validationWorkflow = readFileSync(new URL("../.github/workflows/validate-workspace.yml", import.meta.url), "utf8");
const healthCheck = readFileSync(new URL("../scripts/check-preview-mcp-health.mjs", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function run(env = {}) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), "kit-preview-config-"));
  try {
    const result = spawnSync(process.execPath, [script], {
      cwd,
      env: { ...process.env, PR_NUMBER: "42", ...env },
      encoding: "utf8"
    });
    const configFile = path.join(cwd, "wrangler.preview.jsonc");
    return {
      ...result,
      config: result.status === 0 ? JSON.parse(readFileSync(configFile, "utf8")) : null
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test("general Preview is the default and has no browser MCP dependency", () => {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const config = result.config;
  const preview = config.previews;

  assert.deepEqual(preview.ai, { binding: "AI" });
  assert.equal("browser" in preview, false);
  assert.equal("durable_objects" in preview, false);
  assert.deepEqual(config.migrations, []);
  assert.deepEqual(config.compatibility_flags, ["nodejs_compat"]);
  assert.equal(preview.vars.AI_ENABLED, "true");
  assert.equal(preview.vars.MCP_ENABLED, "false");
  assert.equal("MCP_AUTH_MODE" in preview.vars, false);
  assert.deepEqual(config.assets.run_worker_first, ["/", "/api/*"]);
});

test("browser MCP is added only when explicitly enabled", () => {
  const result = run({ PREVIEW_BROWSER_MCP_ENABLED: "true" });
  assert.equal(result.status, 0, result.stderr);
  const config = result.config;
  const preview = config.previews;

  assert.deepEqual(preview.browser, { binding: "BROWSER" });
  assert.deepEqual(preview.durable_objects.bindings, [
    { name: "MCP_OBJECT", class_name: "WorkspaceMCP" }
  ]);
  assert.deepEqual(config.migrations, [
    { tag: "v1", new_sqlite_classes: ["WorkspaceMCP"] }
  ]);
  assert.deepEqual(config.compatibility_flags, [
    "nodejs_compat",
    "no_websocket_standard_binary_type"
  ]);
  assert.equal(preview.vars.MCP_ENABLED, "true");
  assert.equal(preview.vars.MCP_AUTH_MODE, "none");
  assert.deepEqual(config.assets.run_worker_first, ["/", "/api/*", "/mcp*"]);
  assert.equal(preview.durable_objects.bindings.some(binding => binding.class_name === "BrowserSessionDO"), false);
  assert.equal(preview.durable_objects.bindings.some(binding => binding.class_name === "BrowserSessionDirectoryDO"), false);
  assert.equal("BROWSER_PROVIDER" in preview.vars, false);
  assert.equal("SELF_HOSTED_BROWSER_API_URL" in preview.vars, false);
});

test("invalid browser MCP opt-in values are rejected", () => {
  assert.notEqual(run({ PREVIEW_BROWSER_MCP_ENABLED: "yes" }).status, 0);
  assert.notEqual(run({ PREVIEW_BROWSER_MCP_ENABLED: "1" }).status, 0);
});

test("local E2E keeps Preview project composition without requiring Browser Run", () => {
  assert.ok(localBrowserBuild.includes("PREVIEW_LOCAL=1 bash scripts/build-preview.sh"));
  assert.ok(runtimeBuild.includes('if [ "$build_type" = "preview" ] && [ "${PREVIEW_LOCAL:-0}" != "1" ] && [ "$preview_browser_mcp_enabled" = "true" ]'));
});

test("the optional Preview MCP build is isolated from the normal application Worker", () => {
  assert.ok(runtimeBuild.includes("npx esbuild src/preview-worker.ts"));
  assert.ok(runtimeBuild.includes("npx esbuild src/worker.ts"));
  assert.ok(runtimeBuild.includes("--external:cloudflare:*"));
  assert.ok(runtimeBuild.includes("--external:node:*"));
  assert.ok(runtimeBuild.includes("--external:async_hooks"));
  assert.ok(runtimeBuild.includes("--external:path"));
  assert.ok(previewWorker.includes("createMcpAgent(env.BROWSER"));
  assert.ok(previewWorker.includes("export { PlaywrightMCP as WorkspaceMCP }"));
  assert.ok(previewWorker.includes('url.pathname === "/mcp/health"'));
  assert.ok(previewWorker.includes('url.pathname === "/mcp"'));
});

test("Preview MCP wrapper delegates all non-MCP requests to the standard app Worker", () => {
  assert.ok(previewWorker.includes("return worker.fetch(request, workerEnv as never, ctx);"));
  assert.ok(appWorker.includes('url.pathname.startsWith("/api/")'));
  assert.ok(appWorker.includes("return env.ASSETS.fetch(request)"));
});

test("the trusted workflow gates the optional MCP health check and keeps app smoke tests", () => {
  assert.ok(workflow.includes("PREVIEW_BROWSER_MCP_ENABLED: ${{ vars.PREVIEW_BROWSER_MCP_ENABLED || 'false' }}"));
  assert.ok(workflow.includes("if: ${{ env.PREVIEW_BROWSER_MCP_ENABLED == 'true' }}"));
  assert.ok(workflow.includes("node scripts/check-preview-mcp-health.mjs"));
  assert.ok(workflow.includes("npx playwright test tests/e2e/portfolio-smoke.spec.ts"));
  assert.ok(workflow.includes("npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp@0.0.6 agents@0.0.109"));
  assert.equal("@cloudflare/playwright-mcp" in packageJson.dependencies, false);
  assert.equal("agents" in packageJson.dependencies, false);
  assert.ok(healthCheck.includes('method: "GET"'));
  assert.ok(!healthCheck.includes("initialize"));
  assert.ok(validationWorkflow.includes('PREVIEW_BROWSER_MCP_ENABLED: "true"'));
  assert.ok(validationWorkflow.includes("npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp@0.0.6 agents@0.0.109"));
  assert.ok(validationWorkflow.includes("run: npm run build:preview"));
});

test("invalid PR numbers are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "nope" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0" }).status, 0);
});
