import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFile(path.join(root, file), "utf8");
const json = async file => JSON.parse(await read(file));

async function packageRecords() {
  const records = [];
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === "node_modules") continue;
      const child = path.join(directory, entry.name);
      try {
        const manifest = JSON.parse(await readFile(path.join(child, "package.json"), "utf8"));
        if (manifest.name) records.push({ dir: child, manifest });
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
      await visit(child);
    }
  }
  await visit(path.join(root, "packages"));
  return records;
}

async function runtimeDependencies(application, records) {
  const byName = new Map(records.map(record => [record.manifest.name, record]));
  const pending = [byName.get(application)];
  const visited = new Set();
  const dependencies = new Set();
  while (pending.length) {
    const record = pending.pop();
    if (!record || visited.has(record.manifest.name)) continue;
    visited.add(record.manifest.name);
    const declared = {
      ...record.manifest.dependencies,
      ...record.manifest.optionalDependencies
    };
    for (const name of Object.keys(declared)) {
      dependencies.add(name);
      if (byName.has(name)) pending.push(byName.get(name));
    }
  }
  return dependencies;
}

test("platform package dependencies preserve the workspace's one-way architecture", async () => {
  const records = await packageRecords();
  const byName = new Map(records.map(record => [record.manifest.name, record.manifest]));
  assert.equal(byName.has("@creator-workspace/platform-testing"), false, "live-test execution belongs to platform-validation");
  const dependencies = name => Object.keys(byName.get(name)?.dependencies || {});
  const forbiddenForRegistry = [
    "@creator-workspace/platform-build",
    "@creator-workspace/platform-validation",
    "@creator-workspace/platform-deployment",
    "@creator-workspace/platform-migrations",
    "@creator-workspace/platform-orchestration",
    "@creator-workspace/platform-cli"
  ];
  for (const name of forbiddenForRegistry) {
    assert.ok(!dependencies("@creator-workspace/platform-registry").includes(name), "registry must not depend on " + name);
  }
  const orchestrationDependencies = dependencies("@creator-workspace/platform-orchestration");
  for (const required of [
    "@creator-workspace/platform-registry",
    "@creator-workspace/platform-deployment",
    "@creator-workspace/platform-migrations",
    "@creator-workspace/platform-validation"
  ]) {
    assert.ok(orchestrationDependencies.includes(required), "orchestration must depend on " + required);
  }
  assert.ok(!orchestrationDependencies.includes("@creator-workspace/platform-cli"));
  const validationDependencies = dependencies("@creator-workspace/platform-validation");
  for (const required of ["@creator-workspace/platform-registry", "@creator-workspace/platform-contracts", "@creator-workspace/platform-build", "@creator-workspace/platform-foundation"]) {
    assert.ok(validationDependencies.includes(required), "validation must depend on " + required);
  }
  assert.ok(!validationDependencies.includes("@creator-workspace/platform-testing"), "validation must own live-test execution");
  for (const forbidden of ["@creator-workspace/platform-orchestration", "@creator-workspace/platform-cli"]) {
    assert.ok(!validationDependencies.includes(forbidden), "validation must not depend on " + forbidden);
  }


  for (const packageName of [
    "@creator-workspace/platform-build",
    "@creator-workspace/platform-deployment",
    "@creator-workspace/platform-migrations"
  ]) {
    for (const forbidden of [
      "@creator-workspace/platform-registry",
      "@creator-workspace/platform-orchestration",
      "@creator-workspace/platform-cli"
    ]) {
      assert.ok(!dependencies(packageName).includes(forbidden), packageName + " must not depend on " + forbidden);
    }
  }
  for (const application of ["@creator-workspace/app-idea-garden", "@creator-workspace/app-identity-hub"]) {
    assert.ok(!dependencies(application).includes("@creator-workspace/platform-cli"), application + " must not depend on the CLI");
  }
});

test("capabilities remain provider-neutral and applications declare providers separately", async () => {
  const records = await packageRecords();
  for (const record of records.filter(item => item.dir.startsWith(path.join(root, "packages", "capabilities") + path.sep))) {
    for (const dependency of Object.keys(record.manifest.dependencies || {})) {
      assert.ok(!dependency.startsWith("@creator-workspace/provider-"),
        record.manifest.name + " must not depend on infrastructure provider " + dependency);
    }
  }
  for (const relative of ["packages/apps/idea-garden", "packages/apps/identity-hub"]) {
    const manifest = await json(relative + "/package.json");
    const contract = manifest.creatorWorkspaceApp;
    for (const capability of Object.values(contract.capabilities || {})) {
      assert.ok(capability.package.startsWith("@creator-workspace/capability-"), relative);
    }
    for (const provider of Object.values(contract.runtime?.providers || {})) {
      assert.ok(provider.provider.startsWith("@creator-workspace/provider-"), relative);
    }
  }
});

test("application runtime dependency graphs include only the providers each app needs", async () => {
  const records = await packageRecords();
  const identity = await runtimeDependencies("@creator-workspace/app-identity-hub", records);
  const garden = await runtimeDependencies("@creator-workspace/app-idea-garden", records);
  const platformOperations = [
    "@creator-workspace/platform-registry",
    "@creator-workspace/platform-orchestration",
    "@creator-workspace/platform-build",
    "@creator-workspace/platform-deployment",
    "@creator-workspace/platform-migrations",
    "@creator-workspace/platform-cli"
  ];
  for (const name of platformOperations) {
    assert.ok(!identity.has(name), "Identity Hub runtime must not include " + name);
    assert.ok(!garden.has(name), "Idea Garden runtime must not include " + name);
  }
  assert.ok(identity.has("@creator-workspace/capability-identity"));
  assert.ok(identity.has("@creator-workspace/provider-supabase-identity"));
  assert.ok(!identity.has("@creator-workspace/provider-supabase-data"));
  assert.ok(!identity.has("@creator-workspace/provider-cloudflare-ai"));
  assert.ok(!identity.has("@creator-workspace/provider-supabase-migrations"));
  assert.ok(garden.has("@creator-workspace/capability-identity"));
  assert.ok(garden.has("@creator-workspace/provider-supabase-data"));
  assert.ok(!garden.has("@creator-workspace/provider-supabase-migrations"));
  assert.ok(!garden.has("@creator-workspace/provider-supabase-identity"));
});

test("Preview and Production applications use separate Worker identities and session configuration", async () => {
  const identity = await json("packages/apps/identity-hub/package.json");
  const identityPreview = await json("packages/apps/identity-hub/wrangler.preview.jsonc");
  const identityProduction = await json("packages/apps/identity-hub/wrangler.jsonc");
  const garden = await json("packages/apps/idea-garden/package.json");
  const gardenPreview = await json("packages/apps/idea-garden/wrangler.preview.jsonc");
  const gardenProduction = await json("packages/apps/idea-garden/wrangler.jsonc");
  assert.notEqual(identityPreview.name, identityProduction.name);
  assert.notEqual(gardenPreview.name, gardenProduction.name);
  assert.equal(gardenPreview.services.find(item => item.binding === "IDENTITY_HUB").service, identityPreview.name);
  assert.equal(gardenProduction.services.find(item => item.binding === "IDENTITY_HUB").service, identityProduction.name);
  assert.ok(identity.creatorWorkspaceApp.deployment.profiles.preview.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(garden.creatorWorkspaceApp.deployment.profiles.preview.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(!identity.creatorWorkspaceApp.deployment.profiles.production.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(!garden.creatorWorkspaceApp.deployment.profiles.production.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
});

test("applications consume public capability and provider package entry points", async () => {
  const identityWorker = await read("packages/apps/identity-hub/worker/index.mjs");
  const gardenWorker = await read("packages/apps/idea-garden/worker/index.mjs");
  const capability = await json("packages/capabilities/identity/package.json");
  const capabilityIndex = await read("packages/capabilities/identity/src/index.mjs");
  assert.ok(identityWorker.includes("@creator-workspace/provider-supabase-identity/worker"));
  assert.ok(gardenWorker.includes("@creator-workspace/capability-identity"));
  assert.ok(!gardenWorker.includes("@creator-workspace/capability-identity/worker"));
  assert.equal(capability.exports["."], "./src/index.mjs");
  assert.equal(capability.exports["./worker"], undefined);
  assert.ok(capabilityIndex.includes("createIdentityCapability, createIdentityClient, createIdentitySessionHandler"));
});

test("applications do not duplicate build, deployment, live-test or migration CLI operations", async () => {
  for (const relative of ["packages/apps/idea-garden", "packages/apps/identity-hub"]) {
    const manifest = await json(relative + "/package.json");
    const scripts = Object.keys(manifest.scripts || {});
    assert.ok(scripts.includes("build"), relative);
    assert.ok(scripts.includes("test"), relative);
    assert.deepEqual(scripts.filter(name => /^(deploy:|test:live:|migrate:)/.test(name)), [], relative);
    assert.equal(manifest.devDependencies?.["@creator-workspace/platform-cli"], undefined, relative);
  }
});

test("artifact production and deployment remain connected through the manifest verification contract", async () => {
  const buildIndex = await read("packages/platform/build/src/index.mjs");
  const deployment = await read("packages/platform/deployment/src/deployment.mjs");
  assert.match(buildIndex, /verifyArtifactManifest/);
  assert.match(deployment, /from "@creator-workspace\/platform-build"/);
  assert.match(deployment, /verifyArtifactManifest/);
  assert.doesNotMatch(deployment, /installProviderDependencies|npm install/);
});
