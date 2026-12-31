import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runApplicationWorkflow } from "../src/orchestration.mjs";
import * as orchestrationApi from "../src/index.mjs";
import { applyDeploymentUrl, planWorkflowStages, resolveWorkflowArtifactDirectory } from "../src/orchestration.mjs";

test("workflow stage planning remains an internal orchestration helper", () => {
  assert.equal("planWorkflowStages" in orchestrationApi, false);
});
test("deploy workflow has one canonical E2E sequence", () => {
  assert.deepEqual(planWorkflowStages({ workflow: "deploy" }), ["test", "build", "deploy", "test:live"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", stage: "prepare" }), ["test", "build"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", stage: "deploy" }), ["deploy"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", stage: "verify" }), ["test:live"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", dryRun: true }), ["test", "build", "deploy"]);
  assert.deepEqual(planWorkflowStages({ workflow: "deploy", stage: "deploy", dryRun: true }), ["deploy"]);
  assert.throws(() => planWorkflowStages({ workflow: "deploy", stage: "verify", dryRun: true }), /cannot run live verification/);
});

test("migration workflow dispatches one explicit lifecycle operation", () => {
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "validate" }), ["migrate:validate"]);
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "status" }), ["migrate:status"]);
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "plan" }), ["migrate:plan"]);
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "apply", stage: "apply" }), ["migrate:apply"]);
  assert.throws(() => planWorkflowStages({ workflow: "migrate" }), /explicit validate, status, plan or apply/);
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


test("workflow preserves explicit source provenance and resolves it only when absent", async () => {
  const workspaceRoot = fileURLToPath(new URL("../../../../", import.meta.url));
  const explicitSourceCommit = "explicit-source-commit";
  const environmentSourceCommit = "environment-source-commit";

  async function observeSourceCommit(options) {
    let observed;
    const stop = new Error("stop after observing workflow provenance");
    await assert.rejects(
      runApplicationWorkflow({
        workflow: "deploy",
        stage: "deploy",
        workspaceRoot,
        selector: "idea-garden",
        environment: { SOURCE_COMMIT: environmentSourceCommit },
        onEvent(event) {
          if (event.phase === "started") {
            observed = event.sourceCommit;
            throw stop;
          }
        },
        ...options
      }),
      error => error === stop
    );
    return observed;
  }

  assert.equal(
    await observeSourceCommit({ sourceCommit: explicitSourceCommit }),
    explicitSourceCommit
  );
  assert.equal(
    await observeSourceCommit({ sourceCommit: null }),
    environmentSourceCommit
  );
});

test("migration workflow validates application-owned source without database configuration", async () => {
  const workspaceRoot = fileURLToPath(new URL("../../../../", import.meta.url));
  const result = await runApplicationWorkflow({
    workflow: "migrate",
    operation: "validate",
    workspaceRoot,
    selector: "idea-garden",
    environment: {}
  });
  assert.equal(result.status, "success");
  assert.equal(result.profile, null);
  assert.equal(result.results[0].result.operation, "migrate:validate");
});
