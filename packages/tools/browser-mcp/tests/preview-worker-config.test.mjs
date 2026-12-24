import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const repository = path.resolve(root, "../../..");
const config = JSON.parse(readFileSync(path.join(root, "wrangler.preview.jsonc"), "utf8"));
const sharedWorkflow = readFileSync(path.join(repository, ".github/workflows/run-deploy-browser-mcp.yml"), "utf8");
const developmentWorkflow = readFileSync(path.join(repository, ".github/workflows/deploy-browser-mcp-development.yml"), "utf8");
const previewWorkflow = readFileSync(path.join(repository, ".github/workflows/deploy-browser-mcp-preview.yml"), "utf8");
const cleanup = readFileSync(path.join(repository, ".github/workflows/cleanup-browser-mcp-preview.yml"), "utf8");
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

test("Browser MCP has a manual Development entry point and isolated PR Preview workers", () => {
  assert.match(developmentWorkflow, /workflow_dispatch:/);
  assert.match(developmentWorkflow, /confirm_development/);
  assert.match(developmentWorkflow, /profile: development/);
  assert.match(previewWorkflow, /issue_comment:/);
  assert.match(previewWorkflow, /profile: preview/);
  assert.match(previewWorkflow, /uses: \.\/\.github\/workflows\/run-deploy-browser-mcp\.yml/);
  assert.match(sharedWorkflow, /workflow_call:/);
  assert.match(sharedWorkflow, /creator-workspace-browser-mcp/);
  assert.match(sharedWorkflow, /creator-workspace-browser-mcp-pr-/);
  assert.match(sharedWorkflow, /cloudflare-browser-mcp-preview-pr-/);
  assert.match(cleanup, /types: \[closed\]/);
  assert.match(cleanup, /cleanup-preview\.mjs/);
});

test("Development and PR Preview use the same isolated deployment executor and domain allowlist", () => {
  assert.match(developmentWorkflow, /uses: \.\/\.github\/workflows\/run-deploy-browser-mcp\.yml/);
  assert.match(previewWorkflow, /uses: \.\/\.github\/workflows\/run-deploy-browser-mcp\.yml/);
  assert.match(sharedWorkflow, /BROWSER_MCP_ALLOWED_DOMAINS: \$\{\{ vars\.BROWSER_MCP_ALLOWED_DOMAINS \}\}/);
  assert.match(sharedWorkflow, /environment: Development/);
  assert.match(sharedWorkflow, /prepare-preview-config\.mjs/);
  assert.match(sharedWorkflow, /MCP_OAUTH_PASSPHRASE/);
  assert.match(sharedWorkflow, /TURNSTILE_SECRET_KEY/);
  assert.match(worker, /network: \{ allowedOrigins: allowedDomains \}/);
  assert.match(worker, /serviceWorkers: "block"/);
});

test("Browser MCP build, tests and workflow lint run before Development credentials are made available", () => {
  for (const step of [
    "Lint Browser MCP deployment workflows",
    "Install package dependencies without deployment credentials",
    "Test Browser MCP package without deployment credentials",
    "Build Browser MCP bundle without deployment credentials"
  ]) assert.ok(sharedWorkflow.includes("name: " + step), step);
  assert.match(sharedWorkflow, /Install pinned Wrangler CLI without deployment credentials/);
  assert.match(sharedWorkflow, /environment: Development/);
});
