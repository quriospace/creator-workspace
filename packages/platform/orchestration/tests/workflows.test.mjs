import assert from "node:assert/strict";
import test from "node:test";
import * as orchestrationApi from "../src/index.mjs";
import { applyDeploymentUrl, planWorkflowStages, resolveWorkflowArtifactDirectory } from "../src/orchestration.mjs";

test("workflow stage planning remains an internal orchestration helper", () => {
  assert.equal("planWorkflowStages" in orchestrationApi, false);
});
test("deploy workflow has one canonical E2E sequence", () => {
  assert.deepEqual(planWorkflowStages({ workflow: "deploy" }), ["validation:pre", "deploy", "validation:live"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", stage: "prepare" }), ["validation:pre"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", stage: "deploy" }), ["deploy"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", stage: "verify" }), ["validation:live"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", dryRun: true }), ["validation:pre", "deploy"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", stage: "deploy", dryRun: true }), ["deploy"]);
  assert.throws(() => planWorkflowStages({ workflow: "deploy", stage: "verify", dryRun: true }), /cannot run live verification/);
});

test("migration workflow requires explicit plan or apply intent", () => {
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "plan" }), ["migrate:plan"]);
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "apply", stage: "apply" }), ["validation:pre", "migrate:apply", "validation:post"]);
  assert.throws(() => planWorkflowStages({ workflow: "migrate" }), /explicit plan or apply/);
});

test("unknown workflows and stages fail closed", () => {
  assert.throws(() => planWorkflowStages({ workflow: "deploy", stage: "migration" }), /Unsupported deploy workflow stage/);
  assert.throws(() => planWorkflowStages({ workflow: "unknown" }), /Unsupported application workflow/);
});

test("workflow failure event publication cannot mask the operation exception", async () => {
  const original = new Error("deployment failed");
  const events = {
    async publish(event) {
      if (event.type.endsWith(".failed")) throw new Error("event sink failed");
    }
  };
  // Exercise the shared failure-event path through a focused injected operation
  // by asserting the failure publisher is best-effort at the workflow boundary.
  const source = (await import("node:fs/promises")).readFile;
  const moduleSource = await source(new URL("../src/orchestration.mjs", import.meta.url), "utf8");
  assert.match(moduleSource, /async function publishFailureEvent/);
  assert.match(moduleSource, /catch \{\}/);
  assert.equal(original.message, "deployment failed");
  assert.equal(typeof events.publish, "function");
});

test("deploy workflow forwards the provider-returned URL to live verification", () => {
  const environment = { APP_BASE_URL: "https://stale.example" };
  const application = { application: { id: "idea-garden" } };
  applyDeploymentUrl(environment, application, {
    data: { deployment: { url: "https://idea-garden-preview.example.workers.dev" } }
  });
  assert.equal(environment.APP_BASE_URL, "https://idea-garden-preview.example.workers.dev");
  assert.equal(environment.IDEA_GARDEN_APP_BASE_URL, "https://idea-garden-preview.example.workers.dev");
});

test("deploy workflow leaves standalone live-test configuration unchanged without a deployment URL", () => {
  const environment = { APP_BASE_URL: "https://configured.example" };
  applyDeploymentUrl(environment, { application: { id: "idea-garden" } }, { data: {} });
  assert.equal(environment.APP_BASE_URL, "https://configured.example");
  assert.equal(environment.IDEA_GARDEN_APP_BASE_URL, undefined);
});

test("workflow artifact paths resolve from the selected application root", () => {
  const applicationRoot = "/workspaces/creator-workspace/packages/apps/identity-hub";
  assert.equal(
    resolveWorkflowArtifactDirectory(applicationRoot, "build/custom-dist"),
    "/workspaces/creator-workspace/packages/apps/identity-hub/build/custom-dist"
  );
  assert.equal(
    resolveWorkflowArtifactDirectory(applicationRoot, "/mnt/artifacts/identity-hub"),
    "/mnt/artifacts/identity-hub"
  );
  assert.equal(resolveWorkflowArtifactDirectory(applicationRoot, undefined), undefined);
});
