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

test("Preview validates exact PR HEAD and deploys only through trusted base-revision code", async () => {
  const content = await workflow("deploy-app-preview.yml");
  const helper = await source(".github/scripts/deploy-app-preview.mjs");
  const build = content.slice(content.indexOf("  build:"), content.indexOf("  deploy:"));
  const deploy = content.slice(content.indexOf("  deploy:"), content.indexOf("  live-test:"));
  const live = content.slice(content.indexOf("  live-test:"));
  assert.match(content, /head_sha===pr\.head\.sha/);
  assert.match(content, /app_selector/);
  assert.match(content, /merge_sha/);
  assert.match(content, /environment: Development/);
  assert.match(content, /cloudflare-app-preview/);
  assert.match(build, /\.creator-workspace-artifact\.json/);
  assert.doesNotMatch(build, /secrets\./);
  assert.match(deploy, /ref: \$\{\{ needs\.authorize\.outputs\.base_sha \}\}/);
  assert.match(deploy, /deploy-app-preview\.mjs/);
  assert.match(helper, /assertRealTree/);
  assert.match(helper, /trustedCli/);
  assert.match(helper, /--trusted-app/);
  assert.doesNotMatch(live, /secrets\./);
  assert.match(live, /test:live/);
});

test("Production uses a generic app selector, exact main validation and protected environment", async () => {
  const content = await workflow("deploy-app-production.yml");
  assert.match(content, /type: string/);
  assert.match(content, /confirm_production/);
  assert.match(content, /refs\/heads\/main/);
  assert.match(content, /environment: Production/);
  assert.match(content, /main revision and package validation immediately before deployment/);
  assert.match(content, /AI_ENABLED: "false"/);
  assert.match(content, /\.creator-workspace-artifact\.json/);
  assert.doesNotMatch(content, /for provider in cloudflare-deployment/);
});

test("Migration eligibility is declared by the selected application contract", async () => {
  const content = await workflow("migrate-app.yml");
  const resolver = await source(".github/scripts/resolve-app.mjs");
  assert.match(content, /type: string/);
  assert.match(content, /options: \[plan, apply\]/);
  assert.match(content, /REQUIRE_MIGRATIONS: "true"/);
  assert.match(content, /inputs\.confirmation == 'PLAN'/);
  assert.match(content, /inputs\.confirmation == 'MIGRATE'/);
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

test("runtime provider declarations are checked independently from operation providers", async () => {
  const runtime = await source("packages/runtime/src/manifest-runtime.mjs");
  const worker = await source("packages/apps/idea-garden/worker/index.mjs");
  const manifest = JSON.parse(await source("packages/providers/supabase-data/package.json"));
  assert.match(runtime, /validateRuntimeProvider/);
  assert.match(worker, /validateRuntimeProvider/);
  assert.equal(manifest.creatorWorkspaceProvider.contractVersion, 2);
  assert.ok(manifest.creatorWorkspaceProvider.runtime.exports.includes("createSupabaseDataService"));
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
