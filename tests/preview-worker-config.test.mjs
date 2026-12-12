import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../wrangler.preview.jsonc", import.meta.url), "utf8"));
const productionConfig = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const workflow = readFileSync(new URL("../.github/workflows/preview-projects.yml", import.meta.url), "utf8");
const validationWorkflow = readFileSync(new URL("../.github/workflows/validate-workspace.yml", import.meta.url), "utf8");
const runtimeBuild = readFileSync(new URL("../scripts/build-runtime.sh", import.meta.url), "utf8");
const previewWorker = readFileSync(new URL("../src/preview-worker.ts", import.meta.url), "utf8");
const appWorker = readFileSync(new URL("../src/worker.ts", import.meta.url), "utf8");
const localBrowserBuild = readFileSync(new URL("../scripts/build-test-site.sh", import.meta.url), "utf8");

test("the checked-in Preview Wrangler config always enables the official Cloudflare Playwright MCP", () => {
  const preview = config.previews;
  assert.deepEqual(preview.ai, { binding: "AI" });
  assert.deepEqual(preview.browser, { binding: "BROWSER" });
  assert.deepEqual(preview.durable_objects.bindings, [{ name: "MCP_OBJECT", class_name: "WorkspaceMCP" }]);
  assert.deepEqual(config.migrations, [{ tag: "v1", new_sqlite_classes: ["WorkspaceMCP"] }]);
  assert.deepEqual(config.compatibility_flags, ["nodejs_compat", "no_websocket_standard_binary_type"]);
  assert.equal(preview.vars.AI_ENABLED, "true");
  assert.equal(preview.vars.MCP_ENABLED, "true");
  assert.equal(preview.vars.MCP_AUTH_MODE, "none");
  assert.deepEqual(config.assets.run_worker_first, ["/", "/api/*", "/sse*", "/mcp*"]);
});

test("Preview-only bindings remain isolated from Production Wrangler config", () => {
  assert.deepEqual(productionConfig.previews, {});
  assert.equal("browser" in (productionConfig.previews ?? {}), false);
  assert.equal("durable_objects" in (productionConfig.previews ?? {}), false);
  assert.ok(!productionConfig.compatibility_flags?.includes("no_websocket_standard_binary_type"));
});

test("deployed Preview always bundles MCP while local E2E uses the standard Worker", () => {
  assert.ok(runtimeBuild.includes('if [ "$build_type" = "preview" ] && [ "${PREVIEW_LOCAL:-0}" != "1" ]; then'));
  assert.ok(runtimeBuild.includes("npx esbuild src/preview-worker.ts"));
  assert.ok(runtimeBuild.includes("npx esbuild src/worker.ts"));
  assert.ok(localBrowserBuild.includes("PREVIEW_LOCAL=1 bash scripts/build-preview.sh"));
  assert.ok(!runtimeBuild.includes("PREVIEW_BROWSER_MCP_ENABLED"));
  const install = runtimeBuild.indexOf("npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp@0.0.6 agents@0.0.109");
  const bundle = runtimeBuild.indexOf("npx esbuild src/preview-worker.ts");
  assert.ok(install >= 0 && install < bundle, "MCP dependencies must be installed immediately before Preview Worker bundling");
  assert.ok(!workflow.includes("npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp"));
  assert.ok(!validationWorkflow.includes("npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp"));
});

test("Preview MCP delegates every non-MCP request to the standard app Worker", () => {
  assert.ok(previewWorker.includes("createMcpAgent(env.BROWSER"));
  assert.ok(previewWorker.includes("export { PlaywrightMCP as WorkspaceMCP }"));
  assert.ok(previewWorker.includes('url.pathname === "/mcp/health"'));
  assert.ok(previewWorker.includes('url.pathname === "/mcp"'));
  assert.ok(previewWorker.includes('PlaywrightMCP.serveSSE("/sse"'));
  assert.ok(previewWorker.includes('url.pathname === "/sse" || url.pathname === "/sse/message"'));
  assert.ok(previewWorker.includes('"GET", "POST", "DELETE", "OPTIONS"'));
  assert.ok(previewWorker.includes('"GET", "POST", "OPTIONS"'));
  assert.ok(previewWorker.includes("return worker.fetch(request, workerEnv as never, ctx);"));
  assert.ok(appWorker.includes('url.pathname.startsWith("/api/")'));
  assert.ok(appWorker.includes("return env.ASSETS.fetch(request)"));
});

test("trusted workflows install pinned MCP build dependencies and deploy the static config", () => {
  assert.ok(workflow.includes("--config wrangler.preview.jsonc"));
  assert.ok(workflow.includes("npx playwright test tests/e2e/portfolio-smoke.spec.ts"));
  assert.ok(workflow.includes('preview.vars?.MCP_ENABLED !== "true"'));
  assert.ok(!workflow.includes("PREVIEW_BROWSER_MCP_ENABLED"));
  assert.ok(!workflow.includes("create-preview-wrangler-config"));
  assert.ok(!workflow.includes("check-preview-mcp-health"));
  assert.ok(workflow.includes("node scripts/smoke-preview-mcp.mjs"));
  assert.ok(validationWorkflow.includes("run: npm run build:preview"));
  assert.ok(validationWorkflow.includes("Build the Preview Worker with the official Cloudflare Playwright MCP"));
  assert.ok(!validationWorkflow.includes("PREVIEW_BROWSER_MCP_ENABLED"));
});

test("local stdio config and generated Wrangler scripts are not shipped", () => {
  assert.equal(existsSync(new URL("../.mcp.json.example", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/create-preview-wrangler-config.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../scripts/check-preview-mcp-health.mjs", import.meta.url)), false);
});
