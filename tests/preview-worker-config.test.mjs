import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../wrangler.preview.jsonc", import.meta.url), "utf8"));
const productionConfig = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const workflow = readFileSync(new URL("../.github/workflows/preview-projects.yml", import.meta.url), "utf8");
const validationWorkflow = readFileSync(new URL("../.github/workflows/validate-workspace.yml", import.meta.url), "utf8");
const runtimeBuild = readFileSync(new URL("../scripts/build-runtime.sh", import.meta.url), "utf8");
const previewBuild = readFileSync(new URL("../scripts/build-preview.sh", import.meta.url), "utf8");
const previewWorkerBuild = readFileSync(new URL("../scripts/build-preview-worker.sh", import.meta.url), "utf8");
const appWorker = readFileSync(new URL("../src/worker.ts", import.meta.url), "utf8");
const localBrowserBuild = readFileSync(new URL("../scripts/build-test-site.sh", import.meta.url), "utf8");

test("the checked-in Preview Wrangler config always enables the official Cloudflare Playwright MCP", () => {
  const preview = config.previews;
  assert.deepEqual(preview.ai, { binding: "AI" });
  assert.deepEqual(preview.browser, { binding: "BROWSER" });
  assert.deepEqual(preview.durable_objects.bindings, [{ name: "MCP_OBJECT", class_name: "WorkspaceMCP" }]);
  assert.deepEqual(config.migrations, [{ tag: "v1", new_sqlite_classes: ["WorkspaceMCP"] }]);
  assert.deepEqual(config.compatibility_flags, ["nodejs_compat", "no_websocket_standard_binary_type", "global_fetch_strictly_public"]);
  assert.equal(preview.vars.AI_ENABLED, "true");
  assert.equal(preview.vars.MCP_ENABLED, "true");
  assert.equal("MCP_AUTH_MODE" in preview.vars, false);
  assert.deepEqual(config.assets.run_worker_first, ["/*", "/sse*", "/mcp*"]);
  assert.deepEqual(productionConfig.assets.run_worker_first, ["/*"]);
  assert.ok(appWorker.includes("createTurnstileGate(projectCatalog)"));
});

test("Preview-only bindings remain isolated from Production Wrangler config", () => {
  assert.deepEqual(productionConfig.previews, {});
  assert.equal("browser" in (productionConfig.previews ?? {}), false);
  assert.equal("durable_objects" in (productionConfig.previews ?? {}), false);
  assert.ok(!productionConfig.compatibility_flags?.includes("no_websocket_standard_binary_type"));
});

test("Preview MCP bundling is isolated from the shared Production runtime build", () => {
  assert.ok(runtimeBuild.includes("npx esbuild src/worker.ts"));
  assert.ok(!runtimeBuild.includes("src/preview-worker.ts"));
  assert.ok(previewBuild.includes('if [ "${PREVIEW_LOCAL:-0}" != "1" ]; then'));
  assert.ok(previewBuild.includes("bash scripts/build-preview-worker.sh"));
  assert.ok(previewWorkerBuild.includes("@cloudflare/playwright-mcp@0.0.6"));
  assert.ok(previewWorkerBuild.includes("@cloudflare/workers-oauth-provider@1.4.2"));
  assert.ok(previewWorkerBuild.includes("npx esbuild src/preview-worker.ts"));
  assert.ok(readFileSync(new URL("../src/preview-mcp-oauth.ts", import.meta.url), "utf8").includes("new OAuthProvider"));
  const mcpOAuth = readFileSync(new URL("../src/preview-mcp-oauth.ts", import.meta.url), "utf8");
  assert.ok(mcpOAuth.includes('apiRoute: ["/mcp", "/sse"]'));
  assert.ok(mcpOAuth.includes('scopes.includes("mcp:access")'));
  assert.ok(mcpOAuth.includes('error="insufficient_scope"'));
  assert.ok(previewWorkerBuild.includes("npx esbuild src/preview-worker.ts"));
  assert.ok(!previewWorkerBuild.includes("src/worker.ts"));
  assert.ok(localBrowserBuild.includes("PREVIEW_LOCAL=1 bash scripts/build-preview.sh"));
  assert.ok(!workflow.includes("npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp"));
  assert.ok(!validationWorkflow.includes("npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp"));
});

test("trusted workflows install pinned MCP build dependencies and deploy the static config", () => {
  assert.ok(workflow.includes("--config wrangler.preview.runtime.jsonc"));
  assert.ok(workflow.includes("DEVELOPMENT_OAUTH_KV_NAMESPACE_ID"));
  assert.ok(workflow.includes("DEVELOPMENT_MCP_OAUTH_PASSPHRASE"));
  assert.ok(workflow.includes("DEVELOPMENT_TURNSTILE_SECRET_KEY"));
  assert.ok(workflow.includes("scripts/prepare-preview-wrangler-config.mjs"));
  assert.ok(workflow.includes("global_fetch_strictly_public"));
  assert.ok(workflow.includes("npx playwright test tests/e2e/portfolio-smoke.spec.ts"));
  assert.ok(workflow.includes('preview.vars?.MCP_ENABLED !== "true"'));
  assert.ok(!workflow.includes("MCP_AUTH_MODE"));
  assert.ok(!workflow.includes("PREVIEW_BROWSER_MCP_ENABLED"));
  assert.ok(!workflow.includes("create-preview-wrangler-config"));
  assert.ok(!workflow.includes("check-preview-mcp-health"));
  assert.ok(workflow.includes("node scripts/smoke-preview-mcp.mjs"));
  assert.ok(!workflow.includes("@modelcontextprotocol/sdk@"));
  assert.ok(validationWorkflow.includes("run: npm run build:preview"));
  assert.ok(validationWorkflow.includes("Build the Preview Worker with the official Cloudflare Playwright MCP"));
  assert.ok(!validationWorkflow.includes("PREVIEW_BROWSER_MCP_ENABLED"));
});

test("local stdio config and generated Wrangler scripts are not shipped", () => {
  assert.equal(existsSync(new URL("../.mcp.json.example", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/create-preview-wrangler-config.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/check-preview-mcp-health.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/prepare-preview-wrangler-config.mjs", import.meta.url)), true);
});
