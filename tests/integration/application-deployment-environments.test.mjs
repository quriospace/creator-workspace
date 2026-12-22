import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");

test("Preview and Production identity cookie names remain isolated", () => {
  const workflow = read(".github/workflows/cw-command.yml");
  assert.match(workflow, /'cw_identity_preview' \|\| 'cw_identity'/);
  const identity = JSON.parse(read("packages/apps/identity-hub/package.json"));
  const garden = JSON.parse(read("packages/apps/idea-garden/package.json"));
  assert.ok(identity.creatorWorkspace.deployment.profiles.preview.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(garden.creatorWorkspace.deployment.profiles.preview.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(!identity.creatorWorkspace.deployment.profiles.production.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(!garden.creatorWorkspace.deployment.profiles.production.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
});

test("Identity Hub and consumer application use provider and capability public entry points", () => {
  const identityWorker = read("packages/apps/identity-hub/worker/index.mjs");
  const gardenWorker = read("packages/apps/idea-garden/worker/index.mjs");
  assert.match(identityWorker, /@creator-workspace\/provider-supabase-identity\/worker/);
  const identityCapability = JSON.parse(read("packages/capabilities/identity/package.json"));
  const identityCapabilityIndex = read("packages/capabilities/identity/src/index.mjs");
  assert.ok(gardenWorker.includes("@creator-workspace/capability-identity"));
  assert.ok(!gardenWorker.includes("@creator-workspace/capability-identity/worker"));
  assert.equal(identityCapability.exports["."], "./src/index.mjs");
  assert.equal(identityCapability.exports["./worker"], undefined);
  assert.ok(identityCapabilityIndex.includes("createIdentityCapability, createIdentityClient, createIdentitySessionHandler"));
});
