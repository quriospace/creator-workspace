import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../wrangler.preview.jsonc", import.meta.url), "utf8"));
const productionConfig = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const workflow = readFileSync(new URL("../.github/workflows/deploy-preview.yml", import.meta.url), "utf8");
const runtimeBuild = readFileSync(new URL("../scripts/build-runtime.sh", import.meta.url), "utf8");
const previewBuild = readFileSync(new URL("../scripts/build-preview.sh", import.meta.url), "utf8");
const previewWorkerBuild = readFileSync(new URL("../scripts/build-preview-worker.sh", import.meta.url), "utf8");
const previewWorker = readFileSync(new URL("../src/preview-worker.ts", import.meta.url), "utf8");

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
  assert.ok(runtimeBuild.includes("npx esbuild src/application-worker.ts"));
  assert.ok(!runtimeBuild.includes("src/preview-worker.ts"));
  assert.ok(previewBuild.includes('if [ "${PREVIEW_LOCAL:-0}" != "1" ]; then'));
  assert.ok(previewBuild.includes("bash scripts/build-preview-worker.sh"));
  assert.ok(previewWorkerBuild.includes("@cloudflare/workers-oauth-provider@1.4.2"));
  assert.ok(previewWorkerBuild.includes("@cloudflare/playwright-mcp@0.0.6"));
  assert.ok(previewWorkerBuild.includes("npx esbuild src/preview-worker.ts"));
  assert.ok(!previewWorkerBuild.includes("src/application-worker.ts"));
  assert.ok(previewWorker.includes('import worker from "./application-worker.js";'));
  assert.ok(previewWorker.includes('import { createPreviewWorker } from "./preview-request-handler.mjs";'));
});

test("project Preview workflow builds and deploys one selected artifact with Development configuration", () => {
  assert.ok(workflow.includes("startsWith(github.event.comment.body, '/preview ')"));
  assert.ok(workflow.includes("Use exactly /preview <project-id>."));
  assert.ok(workflow.includes("npm run build:preview --prefix"));
  assert.ok(workflow.includes("DEVELOPMENT_VITE_SUPABASE_URL"));
  assert.ok(workflow.includes("DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY"));
  assert.ok(workflow.includes("DEVELOPMENT_VITE_TURNSTILE_SITE_KEY"));
  assert.ok(workflow.includes("packages/platform/scripts/validate-project-worker-artifact.mjs"));
  assert.ok(workflow.includes("node_modules/.bin/platform:deploy:preview"));
  assert.ok(workflow.includes("/api/projects/$PROJECT_ID/health"));
  assert.doesNotMatch(workflow, /PRODUCTION_VITE_/);
});

test("local stdio config and generated Wrangler scripts are not shipped", () => {
  assert.equal(existsSync(new URL("../.mcp.json.example", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/create-preview-wrangler-config.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/check-preview-mcp-health.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/prepare-preview-wrangler-config.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/smoke-preview-mcp.mjs", import.meta.url)), false);
});