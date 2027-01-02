import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as orchestrationApi from "../src/index.mjs";
import { createPlatformEventBus, createPlatformTask } from "@creator-workspace/platform-foundation";
import { applyDeploymentUrl, planWorkflowStages, resolveWorkflowArtifactDirectory, runApplicationWorkflow } from "../src/orchestration.mjs";

test("orchestration exposes workflow APIs only", () => {
  assert.equal("planWorkflowStages" in orchestrationApi, false);
  assert.equal("runValidation" in orchestrationApi, false);
  assert.equal("createValidationPlan" in orchestrationApi, false);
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
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "apply", stage: "apply" }), ["validation:pre", "migrate:apply"]);
  assert.throws(() => planWorkflowStages({ workflow: "migrate" }), /explicit plan or apply/);
});

test("unknown workflows and stages fail closed", () => {
  assert.throws(() => planWorkflowStages({ workflow: "deploy", stage: "migration" }), /Unsupported deploy workflow stage/);
  assert.throws(() => planWorkflowStages({ workflow: "unknown" }), /Unsupported application workflow/);
});

test("deploy executes pre-validation, deployment and live verification in order", async () => {
  const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");
  const calls = [];
  const result = await runApplicationWorkflow({
    workflow: "deploy", workspaceRoot, selector: "idea-garden", profile: "preview",
    environment: { APP_BASE_URL: "https://stale.example" },
    operationHandlers: {
      "validation:pre": async () => { calls.push("validation:pre"); return { status: "success" }; },
      deploy: async () => {
        calls.push("deploy");
        return { status: "success", data: { deployment: { url: "https://deployed.example" } } };
      },
      "validation:live": async options => {
        calls.push("validation:live");
        assert.equal(options.environment.APP_BASE_URL, "https://deployed.example");
        return { status: "success" };
      }
    }
  });
  assert.deepEqual(calls, ["validation:pre", "deploy", "validation:live"]);
  assert.equal(result.status, "success");
  assert.equal(result.results.length, 3);
});

test("dry-run deploy skips live verification and pre-validation failure prevents deployment", async () => {
  const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");
  const dryRunCalls = [];
  await runApplicationWorkflow({
    workflow: "deploy", dryRun: true, workspaceRoot, selector: "idea-garden", profile: "preview",
    operationHandlers: {
      "validation:pre": async () => { dryRunCalls.push("pre"); return { status: "success" }; },
      deploy: async options => { dryRunCalls.push("deploy"); assert.equal(options.dryRun, true); return { status: "success" }; }
    }
  });
  assert.deepEqual(dryRunCalls, ["pre", "deploy"]);

  const failedCalls = [], events = [];
  const original = new Error("pre-validation failed");
  await assert.rejects(runApplicationWorkflow({
    workflow: "deploy", workspaceRoot, selector: "idea-garden", profile: "preview",
    operationHandlers: {
      "validation:pre": async () => { failedCalls.push("pre"); throw original; },
      deploy: async () => { failedCalls.push("deploy"); return { status: "success" }; }
    },
    events: { async publish(event) { if (event.type.endsWith(".failed")) throw new Error("event sink failed"); } },
    onEvent: event => events.push(event.phase + ":" + event.operation)
  }), error => error === original);
  assert.deepEqual(failedCalls, ["pre"]);
  assert.deepEqual(events, ["started:validation:pre", "failed:validation:pre"]);
});

test("migration apply validates before migration and has no empty post-validation stage", async () => {
  const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");
  const calls = [];
  const result = await runApplicationWorkflow({
    workflow: "migrate", operation: "apply", workspaceRoot, selector: "idea-garden", profile: "preview",
    operationHandlers: {
      "validation:pre": async () => { calls.push("validation:pre"); return { status: "success" }; },
      "migrate:apply": async () => { calls.push("migrate:apply"); return { status: "success" }; }
    }
  });
  assert.deepEqual(calls, ["validation:pre", "migrate:apply"]);
  assert.deepEqual(result.results.map(item => item.operation), calls);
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


test("workflow forwards the resolved source revision to live validation", async () => {
  const workspaceRoot = fileURLToPath(new URL("../../../../", import.meta.url));
  const sourceCommit = "workflow-source-revision";
  let observedSourceCommit;
  await runApplicationWorkflow({
    workflow: "deploy",
    stage: "verify",
    workspaceRoot,
    selector: "idea-garden",
    profile: "preview",
    sourceCommit,
    operationHandlers: {
      "validation:live": async options => {
        observedSourceCommit = options.sourceCommit;
        return { status: "success" };
      }
    }
  });
  assert.equal(observedSourceCommit, sourceCommit);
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


test("workflow operations run as child tasks of the command task", async () => {
  const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");
  const bus = createPlatformEventBus();
  const received = [];
  const callbacks = [];
  bus.subscribe(event => received.push(event));
  const root = createPlatformTask({ events: bus, taskId: "command-root", source: "test" });
  await root.start({ name: "command" });
  await runApplicationWorkflow({
    workflow: "deploy",
    stage: "deploy",
    workspaceRoot,
    selector: "idea-garden",
    events: root.events,
    onEvent: event => callbacks.push(event),
    operationHandlers: {
      deploy: async options => {
        await options.events.publish({
          type: "operation.started", source: "test-operation",
          operationId: "deploy-operation", data: { operation: "deploy" }
        });
        return { status: "success" };
      }
    }
  });
  await root.complete();
  const operation = received.find(event => event.type === "operation.started");
  assert.ok(operation.taskId);
  assert.equal(operation.parentTaskId, "command-root");
  assert.equal(callbacks.find(event => event.phase === "completed").taskId, operation.taskId);
  const task = received.find(event => event.type === "task.started" && event.taskId === operation.taskId);
  assert.equal(task.parentTaskId, "command-root");
});
