import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { discoverValidationPackages } from "@creator-workspace/platform-registry";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFile(path.join(root, file), "utf8");
const workflow = file => source(".github/workflows/" + file);

async function runtimeClosure(relative) {
  const records = await discoverValidationPackages({ workspaceRoot: root });
  const byName = new Map(records.map(record => [record.id, record]));
  const seen = new Set(), pending = [path.resolve(root, relative)], visited = new Set();
  while (pending.length) {
    const directory = pending.pop();
    if (visited.has(directory)) continue;
    visited.add(directory);
    const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
    for (const name of Object.keys(manifest.dependencies || {})) {
      seen.add(name);
      const dependency = byName.get(name);
      if (dependency) pending.push(dependency.dir);
    }
  }
  return seen;
}

test("the single platform workflow is manual and PR-comment triggered, not push or pull_request triggered", async () => {
  const files = (await readdir(path.join(root, ".github/workflows"))).filter(file => file.endsWith(".yml") || file.endsWith(".yaml")).sort();
  assert.deepEqual(files, ["cw-command.yml"]);
  const command = await workflow("cw-command.yml");
  assert.match(command, /issue_comment:/);
  assert.match(command, /workflow_dispatch:/);
  assert.doesNotMatch(command, /^  (?:push|pull_request):/m);
});

test("PR commands use the exact PR head and Development while direct main dispatch uses Production", async () => {
  const command = await workflow("cw-command.yml");
  assert.match(command, /sha=pr\.head\.sha/);
  assert.match(command, /repository=pr\.head\.repo\?\.full_name/);
  assert.match(command, /sha=context\.sha/);
  assert.match(command, /github\.ref != 'refs\/heads\/main'/);
  assert.match(command, /'Development' \|\| 'Production'/);
  assert.match(command, /repository: \$\{\{ steps\.target\.outputs\.repository \}\}/);
  assert.match(command, /ref: \$\{\{ steps\.target\.outputs\.sha \}\}/);
  assert.match(command, /PR HEAD changed during execution/);
  assert.doesNotMatch(command, /author_association|checks\.create|checks\.update|confirm_production/);
});

test("workspace dependencies are installed once before execution without exposing environment secrets to installation", async () => {
  const command = await workflow("cw-command.yml");
  assert.match(command, /npm install --ignore-scripts --no-audit --no-fund/);
  assert.doesNotMatch(command, /install-local-dependencies|npm install --prefix|APP_PATHS|app_paths/);
  const install = command.slice(command.indexOf("      - name: Install the declared workspace dependency graph"), command.indexOf("      - name: Let the platform CLI"));
  assert.doesNotMatch(install, /secrets\./);
  const execute = command.slice(command.indexOf("      - name: Execute the command through the platform CLI"), command.indexOf("      - name: Report the CLI result"));
  assert.match(execute, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(execute, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
  assert.match(execute, /DATA_DATABASE_URL: \$\{\{ secrets\.DATA_DATABASE_URL \}\}/);
});

test("CLI command adapter pins and rejects profile conflicts with the selected GitHub Environment", async () => {
  const main = await source("packages/platform/cli/src/main.mjs");
  assert.match(main, /CW_EXECUTION_PROFILE must be preview or production/);
  assert.match(main, /conflicts with the selected/);
  assert.match(main, /if \(!parsed\.options\.profile\) args\.push/);
  assert.doesNotMatch(main, /app_paths<<CW_PATHS/);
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
  assert.doesNotMatch(deployment, /installProviderDependencies|npm install/);
});

test("operation journal behavior is owned by CLI rather than platform contracts", async () => {
  const contracts = await source("packages/platform/contracts/src/operations.mjs");
  const journal = await source("packages/platform/cli/src/operation-journal.mjs");
  const entrypoint = await source("packages/platform/cli/bin/cw.mjs");
  const operations = await source("packages/platform/cli/src/commands/operations.mjs");
  const main = await source("packages/platform/cli/src/main.mjs");
  assert.doesNotMatch(contracts, /appendOperationEvent/);
  assert.match(journal, /appendOperationEvent/);
  assert.match(operations, /status: "started"/);
  assert.match(operations, /status: "failure"/);
  assert.match(main, /status: "failure",\s+startedAt/);
  assert.match(entrypoint, /runCli/);
  assert.doesNotMatch(entrypoint, /appendOperationEvent|runApplicationWorkflow|buildApplication/);
});

test("migration semantics live in platform and PostgreSQL mechanics live in the named provider implementation", async () => {
  const platform = await source("packages/platform/migrations/src/migrations.mjs");
  const provider = await source("packages/providers/supabase-migrations/src/supabase-migrations-provider.mjs");
  const index = await source("packages/providers/supabase-migrations/src/index.mjs");
  assert.match(platform, /discoverMigrations/);
  assert.match(platform, /createHash/);
  assert.match(platform, /provider\.withLock/);
  assert.match(provider, /pg_advisory_lock/);
  assert.match(provider, /applyMigration/);
  assert.doesNotMatch(provider, /MIGRATION_PATTERN|createHash|readdir/);
  assert.match(index, /createMigrationProvider/);
});

test("package validation uses manifest groups and never installs packages during validation", async () => {
  const registry = await source("packages/platform/registry/src/registry.mjs");
  const engine = await source("packages/platform/orchestration/src/package-validation.mjs");
  const validation = await source("packages/platform/cli/src/commands/validation.mjs");
  const parser = await source("packages/platform/cli/src/cli.mjs");
  assert.match(registry, /validation\.groups\[group\]/);
  assert.match(registry, /byName\.get\(name\)/);
  assert.match(engine, /getValidationChecks\(record, group\)/);
  assert.doesNotMatch(engine, /npmCommand, \["install"/);
  assert.match(validation, /group: options\.group/);
  assert.match(parser, /"group", "base"/);
  assert.doesNotMatch(parser, /variant/);
});

test("registry, operation packages and orchestration retain one-way dependency boundaries", async () => {
  const registry = await source("packages/platform/registry/src/registry.mjs");
  const orchestration = await source("packages/platform/orchestration/src/orchestration.mjs");
  assert.match(registry, /discoverApplications/);
  assert.match(registry, /resolveApplication/);
  assert.doesNotMatch(registry, /platform-(?:build|testing|deployment|migrations|orchestration)/);
  assert.match(orchestration, /planWorkflowStages/);
  assert.match(orchestration, /prepare: Object\.freeze\(\["test", "build"\]\)/);
  assert.match(orchestration, /verify: Object\.freeze\(\["test:live"\]\)/);
  for (const name of ["build", "testing", "deployment", "migrations"]) {
    const manifest = JSON.parse(await source("packages/platform/" + name + "/package.json"));
    assert.ok(!Object.keys(manifest.dependencies || {}).some(dependency => dependency.includes("platform-registry") || dependency.includes("platform-orchestration") || dependency.includes("platform-cli")));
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
  assert.ok(identity.dependencies["@creator-workspace/identity"]);
  assert.ok(garden.dependencies["@creator-workspace/identity"]);
  assert.ok(garden.devDependencies["@creator-workspace/provider-supabase-migrations"]);
});
