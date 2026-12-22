import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("manual command workflow selects exact source revisions and environment boundaries", () => {
  const workflow = read(".github/workflows/cw-command.yml");
  assert.match(workflow, /issue_comment:/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /sha=pr\.head\.sha/);
  assert.match(workflow, /sha=context\.sha/);
  assert.match(workflow, /github\.ref != 'refs\/heads\/main'/);
  assert.match(workflow, /environment: \$\{\{ .*'Development' \|\| 'Production'/);
  assert.doesNotMatch(workflow, /^  (?:pull_request|push):/m);
});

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

test("Identity Hub and consumer application use distinct provider and identity integration entry points", () => {
  const identityWorker = read("packages/apps/identity-hub/worker/index.mjs");
  const gardenWorker = read("packages/apps/idea-garden/worker/index.mjs");
  assert.match(identityWorker, /@creator-workspace\/provider-supabase-identity\/worker/);
  assert.match(gardenWorker, /@creator-workspace\/capability-identity\/worker/);
});
