import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../wrangler.preview.jsonc", import.meta.url), "utf8"));
const productionConfig = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const workflow = readFileSync(new URL("../.github/workflows/preview-projects.yml", import.meta.url), "utf8");
const runtimeBuild = readFileSync(new URL("../scripts/build-runtime.sh", import.meta.url), "utf8");
const previewBuild = readFileSync(new URL("../scripts/build-preview.sh", import.meta.url), "utf8");
const previewWorkerBuild = readFileSync(new URL("../scripts/build-preview-worker.sh", import.meta.url), "utf8");
const previewConfigScript = readFileSync(new URL("../scripts/prepare-preview-wrangler-config.mjs", import.meta.url), "utf8");

test("Preview config enables worker-first assets and the OAuth-protected official MCP", () => {
  assert.deepEqual(config.previews.ai, { binding: "AI" });
  assert.deepEqual(config.previews.browser, { binding: "BROWSER" });
  assert.deepEqual(config.previews.durable_objects.bindings, [{ name: "MCP_OBJECT", class_name: "WorkspaceMCP" }]);
  assert.deepEqual(config.migrations, [{ tag: "v1", new_sqlite_classes: ["WorkspaceMCP"] }]);
  assert.ok(config.compatibility_flags.includes("global_fetch_strictly_public"));
  assert.equal(config.previews.vars.MCP_ENABLED, "true");
  assert.equal("MCP_AUTH_MODE" in config.previews.vars, false);
  assert.deepEqual(config.assets.run_worker_first, ["/*"]);
});

test("Preview-only bindings remain isolated from Production Wrangler config", () => {
  assert.deepEqual(productionConfig.previews, {});
  assert.equal("browser" in (productionConfig.previews ?? {}), false);
  assert.equal("durable_objects" in (productionConfig.previews ?? {}), false);
  assert.ok(!productionConfig.compatibility_flags?.includes("no_websocket_standard_binary_type"));
});

test("Preview OAuth dependencies are pinned and isolated from the Production runtime build", () => {
  assert.ok(runtimeBuild.includes("npx esbuild src/worker.ts"));
  assert.ok(!runtimeBuild.includes("src/preview-worker.ts"));
  assert.ok(previewBuild.includes('if [ "${PREVIEW_LOCAL:-0}" != "1" ]; then'));
  assert.ok(previewBuild.includes("bash scripts/build-preview-worker.sh"));
  assert.ok(previewWorkerBuild.includes("@cloudflare/workers-oauth-provider@1.4.2"));
  assert.ok(previewWorkerBuild.includes("@cloudflare/playwright-mcp@0.0.6"));
  assert.ok(previewWorkerBuild.includes("npx esbuild src/preview-worker.ts"));
  assert.ok(!previewWorkerBuild.includes("src/worker.ts"));
});

test("trusted Preview workflow validates Development secrets and deploys generated runtime config", () => {
  for (const name of [
    "DEVELOPMENT_VITE_TURNSTILE_SITE_KEY",
    "DEVELOPMENT_TURNSTILE_SECRET_KEY",
    "DEVELOPMENT_TURNSTILE_SESSION_SECRET",
    "DEVELOPMENT_MCP_OAUTH_PASSPHRASE",
    "DEVELOPMENT_OAUTH_KV_NAMESPACE_ID"
  ]) assert.ok(workflow.includes(name), "workflow must consume " + name);
  assert.ok(workflow.includes('preview-config-${{ github.run_id }}'));
  assert.ok(workflow.includes("_preview-config/wrangler.jsonc"));
  assert.ok(workflow.includes("_preview-config/wrangler.preview.jsonc"));
  assert.ok(workflow.includes("scripts/prepare-preview-wrangler-config.mjs"));
  assert.ok(previewConfigScript.includes('binding: "OAUTH_KV"'));
  assert.ok(previewConfigScript.includes("wrangler.preview.runtime.jsonc"));
  assert.ok(workflow.includes("wrangler.preview.runtime.jsonc"));
  assert.ok(workflow.includes("scripts/smoke-preview-mcp.mjs"));
  assert.ok(workflow.includes("assert.deepStrictEqual(actual, expected"));
  for (const rejected of [
    "unexpected R2 binding",
    "unexpected D1 binding",
    "unexpected service binding",
    "unexpected Preview variable",
    "unexpected nested AI binding property",
    "unexpected nested assets property",
    "unexpected top-level property"
  ]) assert.ok(workflow.includes(rejected), "trusted deployment policy must test " + rejected);
  assert.ok(workflow.includes("Production Wrangler config"));
  assert.ok(workflow.includes("Preview Wrangler config"));
  assert.ok(!workflow.includes('includes("/mcp*")'));
  assert.ok(!workflow.includes('includes("/sse*")'));
  assert.ok(!workflow.includes("MCP_AUTH_MODE"));
});

test("local stdio config and generated Wrangler scripts are not shipped", () => {
  assert.equal(existsSync(new URL("../.mcp.json.example", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/create-preview-wrangler-config.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/check-preview-mcp-health.mjs", import.meta.url)), false);
});