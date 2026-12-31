import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createPlatformEventBus } from "@creator-workspace/platform-foundation";
import { runLiveValidation, runLocalValidation, runValidationStage } from "../src/workflow.mjs";

const workspaceRoot = fileURLToPath(new URL("../../../../", import.meta.url));

test("local validation adapter runs pre-validation without the build stage", async () => {
  const calls = [];
  const result = await runLocalValidation({
    applicationId: "idea-garden",
    workspaceRoot,
    environment: { PATH: "/safe/bin", HOME: "/safe/home" },
    runner(command, args, options) {
      calls.push({ command, args, cwd: options.cwd, environment: options.env });
      return { status: 0, stdout: "tests passed", stderr: "" };
    }
  });

  assert.equal(result.operation, "test");
  assert.equal(result.status, "success");
  assert.equal(result.data.validation.scope, "apps");
  assert.deepEqual(result.data.validation.results.map(item => item.checkId), [
    "application-contract", "unit-tests", "live-preview", "live-production",
    "deploy-dry-run-preview", "deploy-dry-run-production"
  ]);
  assert.deepEqual(result.data.validation.results.map(item => item.status), [
    "passed", "passed", "skipped", "skipped", "skipped", "skipped"
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, "npm");
  assert.deepEqual(calls[0].args, ["run", "test"]);
  assert.match(calls[0].cwd, /packages[\\/]apps[\\/]idea-garden$/);
  assert.equal(calls[0].environment.CLOUDFLARE_API_TOKEN, undefined);
});

test("validation stage adapter preserves operation identity and reports failed validation", async () => {
  const events = createPlatformEventBus();
  const observedEvents = [];
  events.subscribe(event => observedEvents.push(event));
  const operationId = "validation-stage-123";
  const result = await runValidationStage({
    applicationId: "idea-garden",
    workspaceRoot,
    operationId,
    environment: { PATH: "/safe/bin", HOME: "/safe/home" },
    events,
    runner: () => ({ status: 1, stdout: "", stderr: "simulated validation failure" })
  });

  assert.equal(result.operation, "validation:pre");
  assert.equal(result.operationId, operationId);
  assert.equal(result.status, "failure");
  assert.deepEqual(result.data.validation.results.map(item => item.checkId), [
    "application-contract", "unit-tests", "live-preview", "live-production",
    "deploy-dry-run-preview", "deploy-dry-run-production", "application-build"
  ]);
  assert.deepEqual(result.data.validation.results.map(item => item.status), [
    "passed", "failed", "skipped", "skipped", "skipped", "skipped", "failed"
  ]);
  assert.ok(observedEvents.some(event => event.type === "validation.check.completed"));
  events.close();
});

test("live validation adapter selects live checks and reports missing deployment URL as failure", async () => {
  const result = await runLiveValidation({
    applicationId: "idea-garden",
    workspaceRoot,
    profile: "preview",
    environment: {}
  });

  assert.equal(result.operation, "test:live");
  assert.equal(result.status, "failure");
  assert.equal(result.data.validation.scope, "apps");
  assert.deepEqual(result.data.validation.results.map(item => item.checkId), ["live-tests"]);
  assert.equal(result.data.validation.results[0].status, "failed");
  assert.match(result.data.validation.results[0].diagnostic, /APP_BASE_URL/);
});
