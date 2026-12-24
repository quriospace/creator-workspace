import assert from "node:assert/strict";
import test from "node:test";
import * as orchestrationApi from "../src/index.mjs";
import { planWorkflowStages } from "../src/orchestration.mjs";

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

test("migration workflow requires explicit plan or apply intent", () => {
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "plan" }), ["migrate:plan"]);
  assert.deepEqual(planWorkflowStages({ workflow: "migrate", operation: "apply", stage: "apply" }), ["migrate:apply"]);
  assert.throws(() => planWorkflowStages({ workflow: "migrate" }), /explicit plan or apply/);
});

test("unknown workflows and stages fail closed", () => {
  assert.throws(() => planWorkflowStages({ workflow: "deploy", stage: "migration" }), /Unsupported deploy workflow stage/);
  assert.throws(() => planWorkflowStages({ workflow: "unknown" }), /Unsupported application workflow/);
});
