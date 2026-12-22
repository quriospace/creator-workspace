import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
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

test("the command workflow is the only platform workflow entry point", async () => {
  const files = (await readdir(path.join(root, ".github/workflows"))).filter(file => file.endsWith(".yml") || file.endsWith(".yaml")).sort();
  assert.deepEqual(files, ["cw-command.yml"]);
});

test("PR commands use the exact PR head and Development while direct main dispatch uses Production", async () => {
  const command = await workflow("cw-command.yml");
  assert.match(command, /issue_comment:/);
  assert.match(command, /workflow_dispatch:/);
  assert.match(command, /sha=pr\.head\.sha/);
  assert.match(command, /repository=pr\.head\.repo\?\.full_name/);
  assert.match(command, /sha=context\.sha/);
  assert.match(command, /github\.ref != 'refs\/heads\/main'/);
  assert.match(command, /'Development' \|\| 'Production'/);
  assert.match(command, /repository: \$\{\{ steps\.target\.outputs\.repository \}\}/);
  assert.match(command, /ref: \$\{\{ steps\.target\.outputs\.sha \}\}/);
  assert.match(command, /CW_EXECUTION_PROFILE:/);
  assert.match(command, /PR HEAD changed during execution/);
  assert.doesNotMatch(command, /author_association|checks\.create|checks\.update|Validated PR base SHA|Package validation:/);
  assert.doesNotMatch(command, /confirm_production|main advanced|core\.setFailed\(.*HEAD/);
});

test("the workflow exposes environment values and delegates command execution to cw", async () => {
  const command = await workflow("cw-command.yml");
  assert.match(command, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(command, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
  assert.match(command, /DATA_DATABASE_URL: \$\{\{ secrets\.DATA_DATABASE_URL \}\}/);
  assert.match(command, /command prepare --text/);
  assert.match(command, /command execute --text/);
  assert.match(command, /npm install --prefix "\$APP_PATH"/);
  assert.doesNotMatch(command, /workflow deploy --stage|workflow migrate plan|workflow migrate apply/);
  assert.doesNotMatch(command, /eval/);
});

test("CLI command adapter supports validation and lets the environment choose default profile", async () => {
  const main = await source("packages/platform/cli/src/main.mjs");
  assert.match(main, /loadEnvironment\(\{ envFile: preliminary\.options\["env-file"\]/);
  assert.match(main, /"validate", "apps"/);
  assert.match(main, /if \(profile && \["test:live", "deploy", "migrate", "workflow"\]/);
  assert.doesNotMatch(main, /requested profile does not match|requires one selected application/);
  assert.match(main, /discoverApplications/);
  assert.match(main, /app_paths<<CW_PATHS/);
});

test("Preview resources and Identity Hub cookies are isolated from Production", async () => {
  const identity = JSON.parse(await source("packages/apps/identity-hub/package.json"));
  const identityPreview = JSON.parse(await source("packages/apps/identity-hub/wrangler.preview.jsonc"));
  const identityProduction = JSON.parse(await source("packages/apps/identity-hub/wrangler.jsonc"));
  const garden = JSON.parse(await source("packages/apps/idea-garden/package.json"));
  const gardenPreview = JSON.parse(await source("packages/apps/idea-garden/wrangler.preview.jsonc"));
  const gardenProduction = JSON.parse(await source("packages/apps/idea-garden/wrangler.jsonc"));
  assert.notEqual(identityPreview.name, identityProduction.name);
  assert.notEqual(gardenPreview.name, gardenProduction.name);
  assert.equal(gardenPreview.services.find(item => item.binding === "IDENTITY_HUB").service, identityPreview.name);
  assert.equal(gardenProduction.services.find(item => item.binding === "IDENTITY_HUB").service, identityProduction.name);
  assert.ok(identity.creatorWorkspace.deployment.profiles.preview.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(garden.creatorWorkspace.deployment.profiles.preview.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(!identity.creatorWorkspace.deployment.profiles.production.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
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
  const entrypoint = await source("packages/platform/cli/bin/cw.mjs");
  const operations = await source("packages/platform/cli/src/commands/operations.mjs");
  const main = await source("packages/platform/cli/src/main.mjs");
  assert.match(contracts, /appendOperationEvent/);
  assert.match(operations, /status: "started"/);
  assert.match(operations, /status: "failure"/);
  assert.match(main, /status: "failure",\s+startedAt/);
  assert.match(entrypoint, /runCli/);
  assert.doesNotMatch(entrypoint, /appendOperationEvent|runApplicationWorkflow|buildApplication/);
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

test("package validation is owned by registry, orchestration and CLI", async () => {
  const registry = await source("packages/platform/registry/src/registry.mjs");
  const engine = await source("packages/platform/orchestration/src/package-validation.mjs");
  const validation = await source("packages/platform/cli/src/commands/validation.mjs");
  const cli = await source("packages/platform/cli/src/main.mjs");
  const parser = await source("packages/platform/cli/src/cli.mjs");
  assert.match(registry, /discoverValidationPackages/);
  assert.match(registry, /selectAffectedValidationPackages/);
  assert.match(engine, /spawnSync/);
  assert.match(validation, /validatePackages/);
  assert.match(cli, /runValidationCommand/);
  assert.match(parser, /validate: mode === "packages"/);
});

test("registry, operation packages and orchestration have one-way dependencies", async () => {
  const registry = await source("packages/platform/registry/src/registry.mjs");
  const orchestration = await source("packages/platform/orchestration/src/orchestration.mjs");
  assert.match(registry, /discoverApplications/);
  assert.match(registry, /resolveApplication/);
  assert.doesNotMatch(registry, /platform-(?:build|testing|deployment|migrations|orchestration)/);
  assert.match(orchestration, /planWorkflowStages/);
  assert.match(orchestration, /prepare: Object.freeze\(\["test", "build"\]\)/);
  assert.match(orchestration, /verify: Object.freeze\(\["test:live"\]\)/);
  for (const name of ["build", "testing", "deployment", "migrations"]) {
    const manifest = JSON.parse(await source("packages/platform/" + name + "/package.json"));
    assert.ok(!Object.keys(manifest.dependencies || {}).some(dependency => dependency.includes("platform-registry") || dependency.includes("platform-orchestration") || dependency.includes("platform-cli")));
  }
  const entrypoint = await source("packages/platform/cli/bin/cw.mjs");
  const operations = await source("packages/platform/cli/src/commands/operations.mjs");
  assert.match(entrypoint, /runCli/);
  assert.match(operations, /runApplicationWorkflow/);
  assert.match(operations, /buildApplication/);
  assert.doesNotMatch(entrypoint, /runWorkspaceOperation|runApplicationWorkflow|buildApplication/);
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
