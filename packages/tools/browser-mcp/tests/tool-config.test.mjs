import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const config = JSON.parse(readFileSync(path.join(root, "wrangler.base.jsonc"), "utf8"));
const worker = readFileSync(path.join(root, "worker/index.mjs"), "utf8");
const deployment = readFileSync(path.join(root, "scripts/deploy.mjs"), "utf8");

test("Browser MCP declares a standalone tool lifecycle, not an application contract", () => {
  assert.equal(manifest.creatorWorkspace, undefined);
  assert.equal(manifest.creatorWorkspaceTool.contractVersion, 1);
  assert.equal(manifest.creatorWorkspaceTool.id, "browser-mcp");
  assert.deepEqual(manifest.creatorWorkspaceTool.deployment.profiles, ["preview", "production"]);
  assert.deepEqual(manifest.creatorWorkspaceTool.deployment.prepareScripts, ["test", "build"]);
  assert.equal(manifest.creatorWorkspaceTool.deployment.deployScript, "deploy");
  assert.equal(manifest.creatorWorkspaceTool.deployment.verifyScript, "verify");
  assert.equal(manifest.creatorWorkspaceTool.cleanup, undefined);
  assert.deepEqual(manifest.creatorWorkspaceTool.deployment.environment, [
    "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "BROWSER_MCP_ALLOWED_DOMAINS",
    "BROWSER_MCP_TURNSTILE_SITE_KEY", "BROWSER_MCP_TURNSTILE_SECRET_KEY", "BROWSER_MCP_OAUTH_PASSPHRASE"
  ]);
});

test("base Worker config declares Browser Run, Durable Object, OAuth KV and static assets", () => {
  assert.equal(config.name, "browser-mcp");
  assert.equal(config.main, "./dist/_worker.js");
  assert.equal(config.browser.binding, "BROWSER");
  assert.deepEqual(config.durable_objects.bindings, [{ name: "MCP_OBJECT", class_name: "WorkspaceMCP" }]);
  assert.equal(config.kv_namespaces[0].binding, "OAUTH_KV");
  assert.equal(config.vars.BROWSER_MCP_ENABLED, "true");
  assert.equal(config.assets.directory, "./dist");
});

test("Worker startup enforces the configured hostname allowlist and blocks service workers", () => {
  assert.match(worker, /env\.BROWSER_MCP_ALLOWED_DOMAINS/);
  assert.match(worker, /network: \{ allowedOrigins: allowedDomains \}/);
  assert.match(worker, /serviceWorkers: "block"/);
});

test("tool deploy selects exactly one shared Preview or one Production resource target", () => {
  assert.doesNotMatch(deployment, /CW_PULL_REQUEST_NUMBER|prNumber|browser-mcp-pr-/);
  assert.ok(deployment.includes('? "browser-mcp"'));
  assert.ok(deployment.includes(': "browser-mcp-preview"'));
  assert.match(deployment, /browser-mcp/);
  assert.match(deployment, /"browser-mcp"/);
  assert.match(deployment, /"browser-mcp-preview"/);
  assert.match(deployment, /ensureKvNamespace/);
  assert.match(deployment, /BROWSER_MCP_ALLOWED_DOMAINS/);
  assert.match(deployment, /BROWSER_MCP_TURNSTILE_SITE_KEY/);
  assert.match(deployment, /BROWSER_MCP_TURNSTILE_SECRET_KEY/);
  assert.match(deployment, /BROWSER_MCP_OAUTH_PASSPHRASE/);
  assert.match(deployment, /secret", "bulk"/);
  assert.match(deployment, /deploy", "--config"/);
});

