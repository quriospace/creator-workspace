import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFile(path.join(root, file), "utf8");
const workflow = file => source(".github/workflows/" + file);
async function runtimeClosure(relative) {
  const seen = new Set(), pending = [path.resolve(root, relative)], visited = new Set();
  while (pending.length) {
    const directory = pending.pop();
    if (visited.has(directory)) continue;
    visited.add(directory);
    const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
    for (const [name, spec] of Object.entries(manifest.dependencies || {})) {
      seen.add(name);
      if (typeof spec === "string" && spec.startsWith("file:")) pending.push(path.resolve(directory, spec.slice(5)));
    }
  }
  return seen;
}

test("Preview authorizes the exact PR HEAD and delegates deployment to the shared executor", async () => {
  const entry = await workflow("deploy-app-preview.yml");
  const shared = await workflow("deploy-app.yml");
  const build = shared.slice(shared.indexOf("  preview-build:"), shared.indexOf("  preview-deploy:"));
  const deploy = shared.slice(shared.indexOf("  preview-deploy:"), shared.indexOf("  preview-live-test:"));
  const live = shared.slice(shared.indexOf("  preview-live-test:"), shared.indexOf("  production:"));
  assert.ok(entry.includes("head_sha===pr.head.sha"));
  assert.ok(entry.includes("profile: preview"));
  assert.ok(entry.includes("source_ref: ${{ needs.authorize.outputs.merge_sha }}"));
  assert.ok(!entry.includes("trusted_ref:"));
  assert.match(build, /environment: Development/);
  assert.match(deploy, /environment: Development/);
  assert.match(deploy, /cloudflare-app-preview/);
  assert.ok(build.includes(".creator-workspace-artifact.json"));
  assert.doesNotMatch(build, /secrets\./);
  assert.ok(deploy.includes("ref: ${{ inputs.source_ref }}"));
  assert.ok(deploy.includes("node .github/scripts/deploy-app-preview.mjs"));
  assert.ok(deploy.includes("PR platform and provider code"));
  assert.ok(deploy.includes("Install PR application dependencies without deployment credentials"));
  assert.ok(deploy.includes('npm install --prefix "$APP_PATH" --no-audit --no-fund'));
  assert.ok(!deploy.includes("trusted_ref"));
  assert.ok(!deploy.includes("source-tree"));
  assert.ok(deploy.includes("secrets.CLOUDFLARE_API_TOKEN"));
  for (const name of ["EXPECTED_HEAD", "EXPECTED_BASE", "EXPECTED_MERGE"]) assert.ok(deploy.includes(name));
  assert.doesNotMatch(deploy.slice(0, deploy.indexOf("      - name: Deploy validated PR artifact")), /secrets\./);
  const deployScript = await source(".github/scripts/deploy-app-preview.mjs");
  assert.match(deployScript, /contractVersion !== 2/);
  assert.match(deployScript, /"deploy", "--app", appRoot/);
  assert.doesNotMatch(deployScript, /trustedApplicationDirectory|trusted-app|SOURCE_APP_PATH/);
  assert.doesNotMatch(live, /secrets\./);
  assert.match(live, /test:live/);
});

test("Production entry point stays on the exact main revision and uses the protected Production job", async () => {
  const entry = await workflow("deploy-app-production.yml");
  const shared = await workflow("deploy-app.yml");
  const production = shared.slice(shared.indexOf("  production:"), shared.length);
  assert.match(entry, /github\.ref == 'refs\/heads\/main'/);
  assert.match(entry, /profile: production/);
  assert.match(entry, /source_ref: \$\{\{ github\.sha \}\}/);
  assert.doesNotMatch(entry, /trusted_ref/);
  assert.match(production, /environment: Production/);
  assert.match(production, /inputs\.profile == 'production' && inputs\.confirm_production/);
  assert.match(production, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(production, /Deploy selected Production application/);
  assert.doesNotMatch(production, /source-tree|trusted_ref/);
});

test("Preview and Production migrations have fixed entry points and share one executor", async () => {
  const executor = await workflow("migrate-app.yml");
  const preview = await workflow("migrate-app-preview.yml");
  const production = await workflow("migrate-app-production.yml");
  const resolver = await source(".github/scripts/resolve-app.mjs");
  assert.match(executor, /workflow_call:/);
  assert.match(executor, /REQUIRE_MIGRATIONS: "true"/);
  assert.match(executor, /inputs\.confirmation == 'PLAN'/);
  assert.match(executor, /inputs\.confirmation == 'MIGRATE'/);
  assert.match(executor, /environment: \$\{\{ inputs\.profile == 'preview' && 'Development' \|\| 'Production' \}\}/);
  assert.match(preview, /profile: preview/);
  assert.match(production, /profile: production/);
  const previewInputs = preview.slice(preview.indexOf("    inputs:"), preview.indexOf("permissions:"));
  const productionInputs = production.slice(production.indexOf("    inputs:"), production.indexOf("permissions:"));
  assert.doesNotMatch(previewInputs, /profile:/);
  assert.doesNotMatch(productionInputs, /profile:/);
  assert.match(resolver, /contractVersion !== 2/);
  assert.match(resolver, /valid migration provider, schema and directory/);
});

test("application installs follow only the selected package dependency graph", async () => {
  for (const file of ["deploy-app.yml", "migrate-app.yml"]) {
    const content = await workflow(file);
    assert.match(content, /npm install --prefix "\$APP_PATH"/);
    assert.doesNotMatch(content, /for provider in cloudflare-deployment/);
    assert.doesNotMatch(content, /for package in contracts build deployment testing migrations cli/);
  }
});

test("runtime composes declared capability and provider packages for Idea Garden", async () => {
  const runtime = await source("packages/runtime/src/manifest-runtime.mjs");
  const worker = await source("packages/apps/idea-garden/worker/index.mjs");
  const app = JSON.parse(await source("packages/apps/idea-garden/package.json"));
  assert.match(runtime, /createRuntimeServices/);
  assert.match(runtime, /services do not match metadata/);
  assert.match(worker, /createCapabilityRuntimeFromManifest/);
  assert.doesNotMatch(worker, /validateRuntimeProvider|createCloudflareAIProvider|createSiteverifyHostService/);
  assert.equal(Object.keys(app.creatorWorkspace.runtime.providers).length, 3);
  for (const path of ["packages/providers/cloudflare-turnstile/package.json", "packages/providers/cloudflare-ai/package.json", "packages/providers/supabase-data/package.json"]) {
    const provider = JSON.parse(await source(path));
    assert.equal(provider.creatorWorkspaceProvider.contractVersion, 2);
    assert.ok(provider.creatorWorkspaceProvider.runtime.provides.length > 0);
  }
});

test("artifact manifests bind identity, revision and hashes and are verified before deployment", async () => {
  const build = await source("packages/platform/build/src/build.mjs");
  const deployment = await source("packages/platform/deployment/src/deployment.mjs");
  assert.match(build, /writeArtifactManifest/);
  assert.match(build, /sha256/);
  assert.match(build, /sourceCommit/);
  assert.match(deployment, /verifyArtifactManifest/);
});

test("operation journal records start and terminal state and CLI writes structured failures", async () => {
  const contracts = await source("packages/platform/contracts/src/operations.mjs");
  const cli = await source("packages/platform/cli/bin/cw.mjs");
  assert.match(contracts, /appendOperationEvent/);
  assert.match(cli, /status: "started"/);
  assert.match(cli, /status: "failure"/);
  assert.match(cli, /status: "failure", startedAt/);
});

test("migration connectivity errors include actionable Supabase pooler guidance", async () => {
  const provider = await source("packages/providers/supabase-migrations/src/migrations.mjs");
  const platform = await source("packages/platform/migrations/src/migrations.mjs");
  assert.match(provider, /Session pooler connection string/);
  assert.match(platform, /DATA_DATABASE_URL/);
});

test("application installs bootstrap all transitive local file dependency packages", async () => {
  const installer = await source("packages/platform/cli/scripts/install-local-dependencies.mjs");
  assert.match(installer, /manifest\.dependencies/);
  assert.match(installer, /manifest\.devDependencies/);
  assert.match(installer, /startsWith\("file:"\)/);
  assert.match(installer, /spawnSync\("npm"/);
  for (const file of ["packages/apps/idea-garden/package.json", "packages/apps/identity-hub/package.json"]) {
    const manifest = JSON.parse(await source(file));
    assert.equal(manifest.scripts.postinstall, "node ../../platform/cli/scripts/install-local-dependencies.mjs .");
  }
});

test("application runtime dependency graphs remain isolated", async () => {
  const identity = JSON.parse(await source("packages/apps/identity-hub/package.json"));
  const garden = JSON.parse(await source("packages/apps/idea-garden/package.json"));
  const identityRuntime = await runtimeClosure("packages/apps/identity-hub");
  const gardenRuntime = await runtimeClosure("packages/apps/idea-garden");
  assert.ok(identityRuntime.has("@creator-workspace/provider-supabase-identity"));
  assert.ok(!identityRuntime.has("@creator-workspace/provider-supabase-data"));
  assert.ok(!identityRuntime.has("@creator-workspace/provider-cloudflare-ai"));
  assert.ok(!identityRuntime.has("@creator-workspace/provider-supabase-migrations"));
  assert.ok(gardenRuntime.has("@creator-workspace/provider-supabase-data"));
  assert.ok(!gardenRuntime.has("@creator-workspace/provider-supabase-migrations"));
  assert.ok(!gardenRuntime.has("@creator-workspace/provider-supabase-identity"));
  assert.ok(garden.devDependencies["@creator-workspace/provider-supabase-migrations"]);
});

test("migration semantics live in platform and PostgreSQL mechanics live in provider", async () => {
  const platform = await source("packages/platform/migrations/src/migrations.mjs");
  const provider = await source("packages/providers/supabase-migrations/src/migrations.mjs");
  assert.match(platform, /discoverMigrations/);
  assert.match(platform, /createHash/);
  assert.match(platform, /provider\.withLock/);
  assert.match(provider, /pg_advisory_lock/);
  assert.match(provider, /applyMigration/);
  assert.doesNotMatch(provider, /MIGRATION_PATTERN|createHash|readdir/);
});
