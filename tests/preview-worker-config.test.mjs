import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/create-preview-wrangler-config.mjs", import.meta.url));
const workflow = readFileSync(new URL("../.github/workflows/preview-projects.yml", import.meta.url), "utf8");
function run(env) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), "kit-preview-config-"));
  try {
    const result = spawnSync(process.execPath, [script], { cwd, env: { ...process.env, ...env }, encoding: "utf8" });
    const configFile = path.join(cwd, "wrangler.preview.jsonc");
    return { ...result, config: result.status === 0 ? JSON.parse(readFileSync(configFile, "utf8")) : null };
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

test("every PR Preview enables AI, anonymous MCP and browser resources inside Preview scope", () => {
  const result = run({ PR_NUMBER: "42" });
  assert.equal(result.status, 0, result.stderr);
  const preview = result.config.previews;
  assert.equal(preview.vars.AI_ENABLED, "true");
  assert.equal(preview.vars.AI_MODEL, "@cf/meta/llama-3.1-8b-instruct-fast");
  assert.deepEqual(preview.ai, { binding: "AI" });
  assert.deepEqual(preview.browser, { binding: "BROWSER" });
  assert.deepEqual(preview.durable_objects.bindings.map(binding => binding.class_name), [
    "WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
  assert.deepEqual(result.config.migrations[0].new_sqlite_classes, [
    "WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
  assert.equal(preview.vars.MCP_ENABLED, "true");
  assert.equal(preview.vars.BROWSER_ENABLED, "true");
  assert.equal(preview.vars.MCP_BROWSER_TOOLS_ENABLED, "true");
  assert.equal(preview.vars.BROWSER_PROVIDER, "cloudflare");
  assert.equal(preview.vars.MCP_AUTH_MODE, "none");
  assert.equal("ratelimits" in preview, false);
  assert.equal(result.config.assets.binding, "ASSETS");
  assert.deepEqual(result.config.assets.run_worker_first, ["/", "/api/*", "/mcp*"]);
  assert.equal("MCP_BEARER_TOKEN" in preview.vars, false);
  assert.equal("vars" in result.config, false);
  assert.equal("ai" in result.config, false);
  assert.equal("browser" in result.config, false);
  assert.equal("durable_objects" in result.config, false);
});

test("legacy opt-in environment variables cannot disable Preview MCP", () => {
  const result = run({ PR_NUMBER: "42", MCP_PREVIEW_ENABLED: "false" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.config.previews.vars.MCP_ENABLED, "true");
  assert.equal(result.config.previews.vars.BROWSER_ENABLED, "true");
  assert.equal(result.config.previews.vars.MCP_BROWSER_TOOLS_ENABLED, "true");
  assert.equal(result.config.previews.vars.BROWSER_PROVIDER, "cloudflare");
});

test("the trusted Preview workflow runs expanded MCP acceptance for every successful deployment", () => {
  assert.match(workflow, /mcp_smoke:\n    needs: \[build, deploy\]\n    if: \$\{\{ needs\.deploy\.result == 'success' \}\}/);
  assert.match(workflow, /node platform\/mcp\/scripts\/smoke-test\.mjs/);
  assert.doesNotMatch(workflow, /preview-mcp-enabled|mcp_preview_enabled|MCP_PREVIEW_ENABLED/);
});

test("invalid PR numbers are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "nope" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0" }).status, 0);
});
