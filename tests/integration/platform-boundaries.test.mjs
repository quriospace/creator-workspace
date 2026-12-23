import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { discoverValidationPackages } from "@creator-workspace/platform-registry";
import { parseArguments } from "../../packages/platform/cli/src/cli.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const source = file => readFile(path.join(root, file), "utf8");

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
  assert.match(operations, /async function recordOperationEvent/);
  assert.match(operations, /async function runJournaledOperation/);
  assert.ok(operations.includes('phase === "failed" ? "failure" : "started"'));
  assert.equal(operations.split("appendOperationEvent(").length - 1, 1);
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
  assert.ok(identity.dependencies["@creator-workspace/capability-identity"]);
  assert.ok(garden.dependencies["@creator-workspace/capability-identity"]);
  assert.ok(garden.devDependencies["@creator-workspace/provider-supabase-migrations"]);
});

test("application manifests do not duplicate public CLI operation commands", async () => {
  for (const relative of ["packages/apps/idea-garden", "packages/apps/identity-hub"]) {
    const manifest = JSON.parse(await source(relative + "/package.json"));
    const scripts = Object.keys(manifest.scripts || {});
    assert.ok(scripts.includes("build"), relative);
    assert.ok(scripts.includes("test"), relative);
    assert.deepEqual(scripts.filter(name => /^(deploy:|test:live:|migrate:)/.test(name)), [], relative);
    assert.equal(manifest.devDependencies?.["@creator-workspace/platform-cli"], undefined, relative);
  }
});


test("repository tests belong to root npm scripts, not the platform CLI", async () => {
  assert.throws(() => parseArguments(["validate", "repository"]), /Validation command must be packages/);
  const manifest = JSON.parse(await source("package.json"));
  assert.ok(manifest.scripts["test:repository"].includes("tests/github/command-workflow.test.mjs"));
  assert.ok(manifest.scripts["test:repository"].includes("tests/integration/platform-boundaries.test.mjs"));
  assert.equal(manifest.scripts["deploy:preview:verify"], "node scripts/verify-preview-deployments.mjs");
  const runner = await source("scripts/verify-preview-deployments.mjs");
  const environmentSample = await source(".env.sample");
  assert.match(await source(".gitignore"), /^!\.env\.sample$/m);
  assert.match(runner, /test:repository/);
  assert.match(runner, /cw workflow deploy --app/);
  assert.match(runner, /--env-file/);
  assert.match(runner, /Prepare .* Preview deployment/);
  assert.match(runner, /Execute .* Preview deployment and live verification/);
  assert.match(runner, /Preview verification summary/);
  const testing = await source("packages/platform/testing/src/testing.mjs");
  assert.match(testing, /app\.application\.id\.toUpperCase\(\)/);
  assert.match(testing, /APP_BASE_URL/);
  assert.doesNotMatch(runner, /migrate/);
  for (const name of [
    "IDENTITY_PROVIDER_URL",
    "IDENTITY_PROVIDER_PUBLISHABLE_KEY",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "APP_CONFIG_IDENTITY_PROVIDER_URL",
    "APP_CONFIG_IDENTITY_PROVIDER_PUBLISHABLE_KEY",
    "CLOUDFLARE_API_TOKEN",
    "IDENTITY_COOKIE_SECRET",
    "TURNSTILE_SECRET_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "DATA_DATABASE_URL"
  ]) assert.match(environmentSample, new RegExp("^" + name + "=", "m"));
  assert.doesNotMatch(environmentSample, /^(?:[A-Z0-9_]*(?:SECRET|TOKEN|KEY)[A-Z0-9_]*)=(?!replace-with-)/m);
  assert.doesNotMatch(await source("governance/GITHUB_WORKFLOW.md"), /npm run e2e:cw|scripts\/e2e-cw\.mjs/);
  await assert.rejects(source("scripts/e2e-cw.mjs"), { code: "ENOENT" });
});
