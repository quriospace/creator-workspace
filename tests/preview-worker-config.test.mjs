import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const config = JSON.parse(read("wrangler.preview.jsonc"));
const productionConfig = JSON.parse(read("wrangler.jsonc"));
const runtimeBuild = read("scripts/build-runtime.sh");
const previewBuild = read("scripts/build-preview.sh");
const previewWorkerBuild = read("scripts/build-preview-worker.sh");
const previewConfigScript = new URL("../scripts/prepare-preview-wrangler-config.mjs", import.meta.url);
const previewWorkflow = read(".github/workflows/deploy-preview.yml");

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
  assert.match(runtimeBuild, /esbuild\s+src\/worker\.ts/);
  assert.doesNotMatch(runtimeBuild, /src\/preview-worker\.ts/);
  assert.match(previewBuild, /PREVIEW_LOCAL/);
  assert.match(previewBuild, /build-preview-worker\.sh/);
  assert.match(previewWorkerBuild, /@cloudflare\/workers-oauth-provider@1\.4\.2/);
  assert.match(previewWorkerBuild, /@cloudflare\/playwright-mcp@0\.0\.6/);
  assert.match(previewWorkerBuild, /esbuild\s+src\/preview-worker\.ts/);
  assert.doesNotMatch(previewWorkerBuild, /esbuild\s+src\/worker\.ts/);
});

test("Preview config generation adds only a validated Development OAuth KV binding", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "preview-config-test-"));
  try {
    writeFileSync(path.join(root, "wrangler.preview.jsonc"), JSON.stringify(config));
    execFileSync(process.execPath, [previewConfigScript.pathname], {
      cwd: root,
      env: { ...process.env, OAUTH_KV_NAMESPACE_ID: "a".repeat(32) },
      stdio: "pipe"
    });
    const generated = JSON.parse(readFileSync(path.join(root, "wrangler.preview.runtime.jsonc"), "utf8"));
    assert.deepEqual(generated.previews.kv_namespaces, [{ binding: "OAUTH_KV", id: "a".repeat(32) }]);
    assert.deepEqual(generated.previews.ai, config.previews.ai);
    assert.deepEqual(generated.previews.browser, config.previews.browser);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Preview config generation rejects malformed OAuth KV namespace IDs without writing output", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "preview-config-test-"));
  try {
    writeFileSync(path.join(root, "wrangler.preview.jsonc"), JSON.stringify(config));
    assert.throws(() => execFileSync(process.execPath, [previewConfigScript.pathname], {
      cwd: root,
      env: { ...process.env, OAUTH_KV_NAMESPACE_ID: "not-a-namespace-id" },
      stdio: "pipe"
    }));
    assert.equal(existsSync(path.join(root, "wrangler.preview.runtime.jsonc")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Preview deployment remains an explicitly authorized comment workflow", () => {
  assert.match(previewWorkflow, /issue_comment:\s*\n\s*types:\s*\[created\]/);
  assert.match(previewWorkflow, /comment\.body == '\/deploy-preview'/);
  assert.match(previewWorkflow, /\["OWNER","MEMBER","COLLABORATOR"\]/);
  assert.match(previewWorkflow, /cancel-in-progress:\s*false/);
  assert.match(previewWorkflow, /needs:\s*validation/);
  assert.match(previewWorkflow, /checks\.listForRef/);
  assert.match(previewWorkflow, /latest\.conclusion !== "success"/);
  assert.doesNotMatch(previewWorkflow, /^\s*pull_request_target:/m);
});
