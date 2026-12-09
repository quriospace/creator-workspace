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

test("Preview provisions only the Cloudflare Browser Run session lifecycle bindings", () => {
  const result = run({ PR_NUMBER: "42" });
  assert.equal(result.status, 0, result.stderr);
  const preview = result.config.previews;
  assert.deepEqual(preview.ai, { binding: "AI" });
  assert.deepEqual(preview.browser, { binding: "BROWSER" });
  assert.deepEqual(preview.durable_objects.bindings.map(binding => binding.class_name), [
    "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
  assert.deepEqual(result.config.migrations[0].new_sqlite_classes, [
    "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
  assert.equal(preview.vars.AI_ENABLED, "true");
  assert.equal(preview.vars.BROWSER_SESSION_API_ENABLED, "true");
  assert.equal("MCP_ENABLED" in preview.vars, false);
  assert.equal("BROWSER_PROVIDER" in preview.vars, false);
  assert.equal(result.config.assets.binding, "ASSETS");
  assert.deepEqual(result.config.assets.run_worker_first, ["/", "/api/*"]);
  assert.equal("vars" in result.config, false);
  assert.equal("browser" in result.config, false);
  assert.equal("durable_objects" in result.config, false);
});

test("the Preview workflow does not acquire Browser Run sessions or provision another browser provider", () => {
  assert.ok(workflow.includes("node scripts/create-preview-wrangler-config.mjs"));
  assert.ok(workflow.includes("npx playwright install --with-deps chromium"));
  assert.ok(workflow.includes('"OWNER","COLLABORATOR","MEMBER"'));
  assert.ok(!workflow.includes("PREVIEW_BROWSER_PROVIDER"));
  assert.ok(!workflow.includes("platform/mcp/scripts/smoke-test.mjs"));
  assert.ok(!workflow.includes("platform/browser/self-hosted/Dockerfile"));
  assert.ok(!workflow.includes("cloudflared-linux-amd64"));
});

test("invalid PR numbers are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "nope" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0" }).status, 0);
});
