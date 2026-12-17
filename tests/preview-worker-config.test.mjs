import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";


const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const config = JSON.parse(read("wrangler.preview.jsonc"));
const productionConfig = JSON.parse(read("wrangler.jsonc"));
const runtimeBuild = read("scripts/build-runtime.sh");
const previewBuild = read("scripts/build-preview.sh");
const previewWorkerBuild = read("scripts/build-preview-worker.sh");
const previewConfigScript = new URL("../scripts/prepare-preview-wrangler-config.mjs", import.meta.url);
const previewWorkflow = read(".github/workflows/deploy-preview.yml");
const validationWorkflow = read(".github/workflows/validate-workspace.yml");
const deploymentPolicyStart = previewWorkflow.indexOf("const productionExpected = {");
const deploymentPolicyEnd = previewWorkflow.indexOf("const production = JSON.parse", deploymentPolicyStart);
assert.ok(deploymentPolicyStart >= 0 && deploymentPolicyEnd > deploymentPolicyStart, "trusted deployment policy must be present in the workflow");
const deploymentPolicySource = previewWorkflow.slice(deploymentPolicyStart, deploymentPolicyEnd);
const { validatePreviewDeploymentConfigs } = vm.runInNewContext(
  "(() => { " + deploymentPolicySource + "; return { validatePreviewDeploymentConfigs: (production, preview) => validatePreviewDeploymentConfigs(JSON.parse(production), JSON.parse(preview)) }; })()",
  { assert }
);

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

test("Production and Preview deployment configurations enforce separate exact allowlists", () => {
  assert.doesNotThrow(() => validatePreviewDeploymentConfigs(JSON.stringify(productionConfig), JSON.stringify(config)));
  const productionSecretLeak = structuredClone(productionConfig);
  productionSecretLeak.vars = { PRODUCTION_API_SECRET: "must-not-enter-preview" };
  assert.throws(() => validatePreviewDeploymentConfigs(JSON.stringify(productionSecretLeak), JSON.stringify(config)), /Production Wrangler config/);

  for (const mutate of [
    candidate => { candidate.vars = { PRODUCTION_API_SECRET: "leak" }; },
    candidate => { candidate.env = { production: { vars: { API_SECRET: "leak" } } }; },
    candidate => { candidate.r2_buckets = [{ binding: "PRODUCTION_DATA", bucket_name: "private" }]; },
    candidate => { candidate.d1_databases = [{ binding: "PRODUCTION_DB", database_id: "private" }]; },
    candidate => { candidate.services = [{ binding: "PRODUCTION_SERVICE", service: "private" }]; },
    candidate => { candidate.previews.vars.PRODUCTION_API_SECRET = "leak"; },
    candidate => { candidate.previews.kv_namespaces = [{ binding: "PRODUCTION_KV", id: "private" }]; }
  ]) {
    const contaminated = structuredClone(config);
    mutate(contaminated);
    assert.throws(() => validatePreviewDeploymentConfigs(JSON.stringify(productionConfig), JSON.stringify(contaminated)));
  }
});

test("Preview build and deployment use each Development application setting exactly once", () => {
  const expectedMappings = [
    "VITE_SUPABASE_URL: ${{ vars.DEVELOPMENT_VITE_SUPABASE_URL }}",
    "VITE_SUPABASE_PUBLISHABLE_KEY: ${{ vars.DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY }}",
    "VITE_TURNSTILE_SITE_KEY: ${{ vars.DEVELOPMENT_VITE_TURNSTILE_SITE_KEY }}",
    "TURNSTILE_SECRET_KEY: ${{ secrets.DEVELOPMENT_TURNSTILE_SECRET_KEY }}",
    "TURNSTILE_SESSION_SECRET: ${{ secrets.DEVELOPMENT_TURNSTILE_SESSION_SECRET }}",
    "MCP_OAUTH_PASSPHRASE: ${{ secrets.DEVELOPMENT_MCP_OAUTH_PASSPHRASE }}",
    "OAUTH_KV_NAMESPACE_ID: ${{ vars.DEVELOPMENT_OAUTH_KV_NAMESPACE_ID }}"
  ];
  for (const mapping of expectedMappings) {
    assert.equal(previewWorkflow.split("\n").filter(line => line.trim() === mapping).length, 1, mapping);
  }
  assert.doesNotMatch(previewWorkflow, /PRODUCTION_/);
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
