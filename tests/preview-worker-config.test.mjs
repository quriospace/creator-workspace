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

test("Cloudflare is the default Preview provider and receives only its Browser binding", () => {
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
  assert.equal("SELF_HOSTED_BROWSER_API_URL" in preview.vars, false);
  assert.equal("ratelimits" in preview, false);
  assert.equal(result.config.assets.binding, "ASSETS");
  assert.deepEqual(result.config.assets.run_worker_first, ["/", "/api/*", "/mcp*"]);
  assert.equal("vars" in result.config, false);
  assert.equal("ai" in result.config, false);
  assert.equal("browser" in result.config, false);
  assert.equal("durable_objects" in result.config, false);
});

test("self-hosted Preview selects the HTTP provider without a Cloudflare Browser binding", () => {
  const result = run({
    PR_NUMBER: "42",
    BROWSER_PROVIDER: "self-hosted",
    SELF_HOSTED_BROWSER_API_URL: "https://ephemeral.trycloudflare.com"
  });
  assert.equal(result.status, 0, result.stderr);
  const preview = result.config.previews;
  assert.equal(preview.vars.BROWSER_PROVIDER, "self-hosted");
  assert.equal(preview.vars.SELF_HOSTED_BROWSER_API_URL, "https://ephemeral.trycloudflare.com");
  assert.equal(preview.vars.SELF_HOSTED_BROWSER_API_AUTH_MODE, "none");
  assert.equal("browser" in preview, false);
  assert.equal(preview.vars.MCP_AUTH_MODE, "none");
  assert.deepEqual(preview.durable_objects.bindings.map(binding => binding.class_name), [
    "WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"
  ]);
});

test("invalid provider and unsafe self-hosted URLs are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "42", BROWSER_PROVIDER: "other" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "42", BROWSER_PROVIDER: "self-hosted" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "42", BROWSER_PROVIDER: "self-hosted", SELF_HOSTED_BROWSER_API_URL: "http://example.com" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "42", BROWSER_PROVIDER: "self-hosted", SELF_HOSTED_BROWSER_API_URL: "https://user:pass@example.com" }).status, 0);
});

test("legacy opt-in environment variables cannot disable Preview MCP", () => {
  const result = run({ PR_NUMBER: "42", MCP_PREVIEW_ENABLED: "false" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.config.previews.vars.MCP_ENABLED, "true");
  assert.equal(result.config.previews.vars.BROWSER_ENABLED, "true");
  assert.equal(result.config.previews.vars.MCP_BROWSER_TOOLS_ENABLED, "true");
});

test("the trusted workflow selects one provider per run and runs MCP acceptance in the deploy job", () => {
  assert.ok(workflow.includes("vars.PREVIEW_BROWSER_PROVIDER || 'cloudflare'"));
  assert.ok(workflow.includes("BROWSER_PROVIDER: ${{ env.PREVIEW_BROWSER_PROVIDER }}"));
  assert.ok(workflow.includes("node platform/mcp/scripts/smoke-test.mjs"));
  assert.ok(workflow.includes("platform/browser/self-hosted/Dockerfile"));
  assert.ok(workflow.includes("cloudflared-linux-amd64"));
  assert.ok(!workflow.includes("mcp_smoke:"));
  assert.ok(!workflow.includes("pr-$PR_NUMBER-self-hosted"));
  assert.ok(!workflow.includes("preview-mcp-enabled"));
});

test("invalid PR numbers are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "nope" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0" }).status, 0);
});
