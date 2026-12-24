import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const config = JSON.parse(readFileSync(path.join(root, "wrangler.base.jsonc"), "utf8"));
const worker = readFileSync(path.join(root, "worker/index.mjs"), "utf8");
const deployment = readFileSync(path.join(root, "scripts/deploy.mjs"), "utf8");
const cleanup = readFileSync(path.join(root, "scripts/cleanup.mjs"), "utf8");

test("Browser MCP declares a standalone tool lifecycle, not an application contract", () => {
  assert.equal(manifest.creatorWorkspace, undefined);
  assert.equal(manifest.creatorWorkspaceTool.contractVersion, 1);
  assert.equal(manifest.creatorWorkspaceTool.id, "browser-mcp");
  assert.deepEqual(manifest.creatorWorkspaceTool.deployment.profiles, ["preview", "production"]);
  assert.deepEqual(manifest.creatorWorkspaceTool.deployment.prepareScripts, ["test", "build"]);
  assert.equal(manifest.creatorWorkspaceTool.deployment.deployScript, "deploy");
  assert.equal(manifest.creatorWorkspaceTool.deployment.verifyScript, "verify");
  assert.equal(manifest.creatorWorkspaceTool.cleanup.script, "cleanup");
});

test("base Worker config declares Browser Run, Durable Object, OAuth KV and static assets", () => {
  assert.equal(config.main, "./dist/_worker.js");
  assert.equal(config.browser.binding, "BROWSER");
  assert.deepEqual(config.durable_objects.bindings, [{ name: "MCP_OBJECT", class_name: "WorkspaceMCP" }]);
  assert.equal(config.kv_namespaces[0].binding, "OAUTH_KV");
  assert.equal(config.vars.MCP_ENABLED, "true");
  assert.equal(config.assets.directory, "./dist");
});

test("Worker startup enforces the configured hostname allowlist and blocks service workers", () => {
  assert.match(worker, /network: \{ allowedOrigins: allowedDomains \}/);
  assert.match(worker, /serviceWorkers: "block"/);
});

test("tool deploy selects isolated PR Preview, shared Development or separate Production resources", () => {
  assert.match(deployment, /CW_PULL_REQUEST_NUMBER/);
  assert.match(deployment, /profile === "production"/);
  assert.match(deployment, /PR-scoped Browser MCP deployments require the preview profile/);
  assert.match(deployment, /creator-workspace-browser-mcp-pr-/);
  assert.match(deployment, /creator-workspace-browser-mcp/);
  assert.match(deployment, /creator-workspace-browser-mcp-production/);
  assert.match(deployment, /ensureKvNamespace/);
  assert.match(deployment, /BROWSER_MCP_ALLOWED_DOMAINS/);
  assert.match(deployment, /TURNSTILE_SECRET_KEY/);
  assert.match(deployment, /MCP_OAUTH_PASSPHRASE/);
  assert.match(deployment, /secret", "bulk"/);
  assert.match(deployment, /deploy", "--config"/);
});

test("cleanup is idempotent and scoped to the supplied PR resources", () => {
  assert.match(cleanup, /CW_EXECUTION_PROFILE === "production"/);
  assert.match(cleanup, /creator-workspace-browser-mcp-pr-/);
  assert.match(cleanup, /deleteWorkerScript/);
  assert.match(cleanup, /deleteKvNamespace/);
});
