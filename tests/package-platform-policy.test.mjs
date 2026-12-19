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

test("Preview validates exact PR HEAD and deploys the merge revision with Development-only credentials", async () => {
  const content = await workflow("deploy-app-preview.yml");
  const build = content.slice(content.indexOf("  build:"), content.indexOf("  deploy:"));
  const deploy = content.slice(content.indexOf("  deploy:"), content.indexOf("  live-test:"));
  const live = content.slice(content.indexOf("  live-test:"));
  assert.match(content, /head_sha===pr\.head\.sha/);
  assert.match(content, /app_id/);
  assert.match(content, /merge_sha/);
  assert.match(content, /environment: Development/);
  assert.match(content, /cloudflare-app-preview/);
  assert.match(build, /\.creator-workspace-artifact\.json/);
  assert.doesNotMatch(build, /secrets\./);
  assert.match(deploy, /ref: \$\{\{ needs\.authorize\.outputs\.merge_sha \}\}/);
  assert.match(deploy, /node packages\/platform\/cli\/bin\/cw\.mjs deploy --app/);
  assert.match(deploy, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(deploy, /app_id == 'idea-garden' && secrets\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(deploy, /deploy-app-preview\.mjs|SOURCE_APP_PATH|--trusted-app/);
  assert.doesNotMatch(live, /secrets\./);
  assert.match(live, /test:live/);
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
  for (const file of ["deploy-app-preview.yml", "deploy-app-production.yml", "migrate-app.yml"]) {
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
