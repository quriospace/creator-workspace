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

test("every PR Preview scopes AI, MCP and browser bindings to the Preview without a rate limiter", () => {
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

test("invalid PR numbers are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "nope" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0" }).status, 0);
});
