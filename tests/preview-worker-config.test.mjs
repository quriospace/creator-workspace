import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/create-preview-wrangler-config.mjs", import.meta.url));
function run(env) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), "kit-preview-config-"));
  try {
    const result = spawnSync(process.execPath, [script], { cwd, env: { ...process.env, ...env }, encoding: "utf8" });
    const configFile = path.join(cwd, "wrangler.preview.jsonc");
    return { ...result, config: result.status === 0 ? JSON.parse(readFileSync(configFile, "utf8")) : null };
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

test("every PR Preview enables Workers AI without implicitly enabling MCP/browser resources", () => {
  const result = run({ PR_NUMBER: "42", MCP_PREVIEW_ENABLED: "false" });
  assert.equal(result.status, 0, result.stderr);
  const preview = result.config.previews;
  assert.equal(preview.vars.AI_ENABLED, "true");
  assert.equal(preview.vars.AI_MODEL, "@cf/meta/llama-3.1-8b-instruct-fast");
  assert.deepEqual(preview.ai, { binding: "AI" });
  assert.equal("browser" in preview, false);
  assert.equal("durable_objects" in preview, false);
  assert.equal("migrations" in result.config, false);
  assert.equal("MCP_ENABLED" in preview.vars, false);
  assert.equal("MCP_BROWSER_ENABLED" in preview.vars, false);
  assert.equal("MCP_AUTH_MODE" in preview.vars, false);
  assert.equal("ratelimits" in preview, false);
  assert.equal(result.config.assets.binding, "ASSETS");
  assert.deepEqual(result.config.assets.run_worker_first, ["/", "/api/*"]);
  assert.equal("vars" in result.config, false);
  assert.equal("ai" in result.config, false);
  assert.equal("browser" in result.config, false);
  assert.equal("durable_objects" in result.config, false);
});

test("explicit MCP Preview opt-in adds all required classes, bindings and routing", () => {
  const result = run({ PR_NUMBER: "16", MCP_PREVIEW_ENABLED: "true" });
  assert.equal(result.status, 0, result.stderr);
  const preview = result.config.previews;
  assert.deepEqual(preview.ai, { binding: "AI" });
  assert.deepEqual(preview.browser, { binding: "BROWSER" });
  assert.deepEqual(preview.durable_objects.bindings.map(binding => binding.class_name), [
    "WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
  assert.deepEqual(result.config.migrations[0].new_sqlite_classes, [
    "WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
  assert.equal(preview.vars.AI_ENABLED, "true");
  assert.equal(preview.vars.MCP_ENABLED, "true");
  assert.equal(preview.vars.MCP_BROWSER_ENABLED, "true");
  assert.equal(preview.vars.MCP_AUTH_MODE, "none");
  assert.equal("ratelimits" in preview, false);
  assert.deepEqual(result.config.assets.run_worker_first, ["/", "/api/*", "/mcp*"]);
});

test("invalid PR numbers and missing/invalid MCP opt-in are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "nope", MCP_PREVIEW_ENABLED: "false" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0", MCP_PREVIEW_ENABLED: "false" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "42" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "42", MCP_PREVIEW_ENABLED: "yes" }).status, 0);
});
