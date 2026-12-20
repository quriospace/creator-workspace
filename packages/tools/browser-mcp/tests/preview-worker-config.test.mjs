import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const config = JSON.parse(readFileSync(path.join(root, "wrangler.preview.jsonc"), "utf8"));
const sharedWorkflow = readFileSync(path.resolve(root, "../../..", ".github/workflows/deploy-browser-mcp.yml"), "utf8");
const previewWorkflow = readFileSync(path.resolve(root, "../../..", ".github/workflows/deploy-browser-mcp-preview.yml"), "utf8");
const cleanup = readFileSync(path.resolve(root, "../../..", ".github/workflows/cleanup-browser-mcp-preview.yml"), "utf8");
const worker = readFileSync(path.join(root, "worker/index.mjs"), "utf8");
const prepare = readFileSync(path.join(root, "scripts/prepare-preview-config.mjs"), "utf8");

test("Browser MCP uses Wrangler's top-level Browser Run, Durable Object, KV and vars bindings", () => {
  assert.equal(config.main, "./dist/_worker.js");
  assert.equal(config.browser.binding, "BROWSER");
  assert.deepEqual(config.durable_objects.bindings, [{ name: "MCP_OBJECT", class_name: "WorkspaceMCP" }]);
  assert.equal(config.kv_namespaces[0].binding, "OAUTH_KV");
  assert.equal(config.vars.MCP_ENABLED, "true");
  assert.equal("previews" in config, false);
  assert.match(prepare, /config\.kv_namespaces =/);
  assert.match(prepare, /config\.vars\.BROWSER_MCP_ALLOWED_DOMAINS/);
});

test("Browser MCP has an independent shared Development Worker and isolated PR Preview workers", () => {
  assert.match(sharedWorkflow, /workflow_dispatch:/);
  assert.match(sharedWorkflow, /WORKER_NAME: creator-workspace-browser-mcp/);
  assert.match(sharedWorkflow, /group: cloudflare-browser-mcp-development/);
  assert.match(previewWorkflow, /issue_comment:/);
  assert.match(previewWorkflow, /WORKER_NAME: creator-workspace-browser-mcp-pr-/);
  assert.match(previewWorkflow, /cloudflare-browser-mcp-preview-pr-/);
  assert.match(cleanup, /types: \[closed\]/);
  assert.match(cleanup, /cleanup-preview\.mjs/);
});

test("both deployment paths use the same mandatory Development domain allowlist", () => {
  for (const workflow of [sharedWorkflow, previewWorkflow]) {
    assert.match(workflow, /BROWSER_MCP_ALLOWED_DOMAINS: \$\{\{ vars\.BROWSER_MCP_ALLOWED_DOMAINS \}\}/);
    assert.match(workflow, /environment: Development/);
    assert.match(workflow, /prepare-preview-config\.mjs/);
    assert.match(workflow, /MCP_OAUTH_PASSPHRASE/);
    assert.match(workflow, /TURNSTILE_SECRET_KEY/);
  }
  assert.match(worker, /network: \{ allowedOrigins: allowedDomains \}/);
  assert.match(worker, /serviceWorkers: "block"/);
});

test("Browser MCP build and tests run before Development credentials are made available", () => {
  for (const workflow of [sharedWorkflow, previewWorkflow]) {
    assert.match(workflow, /Install package dependencies without deployment credentials/);
    assert.match(workflow, /Test Browser MCP package without deployment credentials/);
    assert.match(workflow, /Build Browser MCP bundle without deployment credentials/);
    assert.match(workflow, /Install pinned Wrangler CLI without deployment credentials/);
  }
});
