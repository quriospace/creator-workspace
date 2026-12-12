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
const localBrowserBuild = readFileSync(new URL("../scripts/build-test-site.sh", import.meta.url), "utf8");
const validationWorkflow = readFileSync(new URL("../.github/workflows/validate-workspace.yml", import.meta.url), "utf8");

function run(env) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), "kit-preview-config-"));
  try {
    const result = spawnSync(process.execPath, [script], {
      cwd,
      env: { ...process.env, ...env },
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

test("Preview config exposes only the official Cloudflare Playwright MCP dependencies", () => {
  const result = run({ PR_NUMBER: "42" });
  assert.equal(result.status, 0, result.stderr);
  const config = result.config;
  const preview = config.previews;

  assert.deepEqual(preview.ai, { binding: "AI" });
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
  assert.equal(preview.vars.AI_ENABLED, "true");
  assert.equal(preview.vars.AI_MODEL, "@cf/meta/llama-3.1-8b-instruct-fast");
  assert.equal(preview.vars.MCP_ENABLED, "true");
  assert.equal(preview.vars.MCP_AUTH_MODE, "none");
  assert.equal("BROWSER_ENABLED" in preview.vars, false);
  assert.equal("MCP_BROWSER_TOOLS_ENABLED" in preview.vars, false);
  assert.equal("BROWSER_PROVIDER" in preview.vars, false);
  assert.equal(preview.durable_objects.bindings.some(binding => binding.class_name === "BrowserSessionDO"), false);
  assert.equal(preview.durable_objects.bindings.some(binding => binding.class_name === "BrowserSessionDirectoryDO"), false);
  assert.equal("ratelimits" in preview, false);
  assert.deepEqual(config.assets.run_worker_first, ["/", "/api/*", "/mcp*"]);
  assert.equal("vars" in config, false);
  assert.equal("ai" in config, false);
  assert.equal("browser" in config, false);
  assert.equal("durable_objects" in config, false);
});

test("local E2E avoids the remote Browser binding while CI separately builds Preview", () => {
  assert.ok(localBrowserBuild.includes("PREVIEW_LOCAL=1 bash scripts/build-preview.sh"));
  assert.ok(validationWorkflow.includes("Build the Preview Worker without starting a Browser Run session"));
  assert.ok(validationWorkflow.includes("run: npm run build:preview"));
});

test("Production and Preview compile different Worker entrypoints", () => {
  assert.ok(runtimeBuild.includes('if [ "$build_type" = "preview" ]'));
  assert.ok(runtimeBuild.includes('if [ "$build_type" = "preview" ] && [ "${PREVIEW_LOCAL:-0}" != "1" ]'));
  assert.ok(runtimeBuild.includes("npx esbuild src/preview-worker.ts"));
  assert.ok(runtimeBuild.includes("--external:cloudflare:*"));
  assert.ok(runtimeBuild.includes("--external:node:*"));
  assert.ok(runtimeBuild.includes("--external:async_hooks"));
  assert.ok(runtimeBuild.includes("--external:path"));
  assert.ok(runtimeBuild.includes("npx esbuild src/worker.ts"));
  assert.ok(previewWorker.includes("createMcpAgent(env.BROWSER"));
  assert.ok(previewWorker.includes("export { PlaywrightMCP as WorkspaceMCP }"));
  assert.ok(previewWorker.includes('url.pathname === "/mcp/health"'));
  assert.ok(previewWorker.includes('url.pathname === "/mcp"'));
});

test("trusted Preview workflow uses a non-browser MCP readiness probe", () => {
  assert.ok(workflow.includes("node platform/mcp/scripts/smoke-test.mjs"));
  assert.ok(workflow.includes("MCP_ENDPOINT: ${{ steps.preview.outputs.preview_url }}/mcp"));
  assert.ok(!workflow.includes("PREVIEW_BROWSER_PROVIDER"));
  assert.ok(!workflow.includes("platform/browser/self-hosted/Dockerfile"));
  assert.ok(!workflow.includes("cloudflared-linux-amd64"));
  assert.ok(!workflow.includes("MCP_BROWSER_CREATE_COOLDOWN_MS"));
});

test("invalid PR numbers are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "nope" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0" }).status, 0);
});
