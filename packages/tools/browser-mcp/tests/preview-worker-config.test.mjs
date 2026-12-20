import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const config = JSON.parse(readFileSync(path.join(root, "wrangler.preview.jsonc"), "utf8"));
const workflow = readFileSync(path.resolve(root, "../../..", ".github/workflows/deploy-browser-mcp-preview.yml"), "utf8");
const cleanup = readFileSync(path.resolve(root, "../../..", ".github/workflows/cleanup-browser-mcp-preview.yml"), "utf8");

test("Browser MCP is a dedicated Preview-only Worker", () => {
  assert.equal(config.name, "creator-workspace-browser-mcp-preview");
  assert.match(workflow, /config\.name="creator-workspace-browser-mcp-pr-"\+prNumber/);
  assert.match(workflow, /cloudflare-browser-mcp-preview-pr-\$\{\{ needs\.authorize\.outputs\.pr_number \}\}/);
  assert.match(cleanup, /workers\/scripts\/\$\{name\}/);
  assert.match(cleanup, /types: \[closed\]/);
  assert.equal(config.main, "./dist/_worker.js");
  assert.equal(config.previews.browser.binding, "BROWSER");
  assert.deepEqual(config.previews.durable_objects.bindings, [{ name: "MCP_OBJECT", class_name: "WorkspaceMCP" }]);
  assert.equal(config.previews.kv_namespaces[0].binding, "OAUTH_KV");
  assert.equal(config.previews.vars.MCP_ENABLED, "true");
});

test("deployment keeps Browser Run and OAuth secrets in the trusted deploy job", () => {
  assert.match(workflow, /environment: Development/);
  assert.match(workflow, /  deploy:[\s\S]*?permissions:\n      checks: read/);
  assert.match(workflow, /MCP_OAUTH_PASSPHRASE\.length<32/);
  assert.match(workflow, /prepare-preview-config\.mjs/);
  assert.match(workflow, /Install pinned Wrangler CLI without deployment credentials/);
  assert.match(cleanup, /cleanup-preview\.mjs/);
  assert.match(workflow, /DEVELOPMENT_MCP_OAUTH_PASSPHRASE/);
  assert.match(workflow, /DEVELOPMENT_TURNSTILE_SECRET_KEY/);
  assert.match(workflow, /npm install --prefix packages\/tools\/browser-mcp/);
});
