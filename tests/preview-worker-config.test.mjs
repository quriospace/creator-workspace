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

test("every PR Preview enables AI without a rate-limiter binding or namespace ID", () => {
  const result = run({ PR_NUMBER: "42" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.config.vars.AI_ENABLED, "true");
  assert.equal(result.config.vars.AI_MODEL, "@cf/meta/llama-3.1-8b-instruct-fast");
  assert.deepEqual(result.config.ai, { binding: "AI" });
  assert.deepEqual(result.config.browser, { binding: "BROWSER" });
  assert.deepEqual(result.config.durable_objects.bindings.map(binding => binding.class_name), [
    "WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
  assert.deepEqual(result.config.migrations[0].new_sqlite_classes, [
    "WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
  assert.equal(result.config.vars.MCP_ENABLED, "true");
  assert.equal(result.config.vars.MCP_BROWSER_ENABLED, "true");
  assert.equal(result.config.vars.MCP_AUTH_MODE, "none");
  assert.equal("ratelimits" in result.config, false);
  assert.equal(result.config.assets.binding, "ASSETS");
  assert.deepEqual(result.config.assets.run_worker_first, ["/", "/api/*", "/mcp*"]);
  assert.equal("MCP_BEARER_TOKEN" in result.config.vars, false);
});

test("invalid PR numbers are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "nope" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0" }).status, 0);
});
