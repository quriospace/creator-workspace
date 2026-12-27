import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { createValidationPlan, runValidation } from "../src/index.mjs";
import { createPlatformEventBus } from "@creator-workspace/platform-foundation";

const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");

test("package plan includes automatic contracts and required declared checks", async () => {
  const plan = await createValidationPlan({ scope: "packages", workspaceRoot });
  assert.equal(plan.scope, "packages");
  assert.ok(plan.checks.some(item => item.checkId === "package-contract"));
  assert.ok(plan.checks.some(item => item.id === "unit-tests" && item.required === true));
  assert.ok(!plan.checks.some(item => item.scope === "apps"));
});

test("default package validation runs required checks for all packages with a sanitized environment", async () => {
  const events = createPlatformEventBus(), received = [], calls = [];
  events.subscribe(event => received.push(event));
  const environment = { PATH: "/bin", HOME: "/tmp", IDENTITY_PROVIDER_URL: "https://must-not-be-inherited.example", CLOUDFLARE_API_TOKEN: "must-not-be-inherited" };
  const result = await runValidation({
    scope: "packages", workspaceRoot, environment, events,
    runner: (command, args, options) => {
      calls.push({ command, args, environment: options.env, stdio: options.stdio });
      return { status: 0, stdout: "test output", stderr: "" };
    }
  });
  assert.equal(result.status, "success");
  assert.ok(result.selected.length >= 18);
  assert.ok(calls.length >= result.selected.length);
  assert.ok(received.some(event => event.type === "validation.check.output" && event.data.stream === "stdout"));
  assert.ok(received.some(event => event.type === "validation.check.completed"));
  for (const call of calls) {
    assert.equal(call.environment.IDENTITY_PROVIDER_URL, undefined);
    assert.equal(call.environment.CLOUDFLARE_API_TOKEN, undefined);
    assert.equal(call.environment.NODE_ENV, "test");
    assert.deepEqual(call.stdio, ["ignore", "pipe", "pipe"]);
  }
  events.close();
});

test("package targeting selects only one package unless dependents are explicitly requested", async () => {
  const calls = [];
  const result = await runValidation({
    scope: "packages", workspaceRoot, packageId: "@creator-workspace/platform-contracts",
    runner: (command, args) => { calls.push(args); return { status: 0, stdout: "", stderr: "" }; }
  });
  assert.deepEqual(result.selected, ["@creator-workspace/platform-contracts"]);
  assert.ok(calls.length > 0);
  const expanded = await runValidation({
    scope: "packages", workspaceRoot, packageId: "@creator-workspace/platform-contracts", includeDependents: true,
    runner: () => ({ status: 0, stdout: "", stderr: "" })
  });
  assert.ok(expanded.selected.length >= result.selected.length);
});

test("app plan composes inferred unit tests and builds with explicitly tagged live checks", async () => {
  const plan = await createValidationPlan({ scope: "apps", workspaceRoot, tags: ["live", "preview"] });
  assert.ok(plan.checks.some(item => item.checkId === "application-contract"));
  assert.ok(plan.checks.some(item => item.id === "unit-tests" && item.script === "test" && item.required === true));
  assert.ok(plan.checks.some(item => item.checkId === "application-build"));
  assert.ok(plan.checks.some(item => item.id === "live-preview" && item.required === false));
  assert.ok(!plan.checks.some(item => item.id === "live-production"));
  assert.ok(!plan.checks.some(item => item.id === "deploy-dry-run-preview"));
});

test("workspace plan composes workspace, package and app scopes", async () => {
  const plan = await createValidationPlan({ scope: "workspaces", workspaceRoot });
  assert.ok(plan.checks.some(item => item.checkId === "workspace-contract"));
  assert.ok(plan.checks.some(item => item.scope === "packages"));
  assert.ok(plan.checks.some(item => item.scope === "apps" && item.checkId === "application-build"));
});

test("validation continues through independent package check failures and aggregates the result", async () => {
  const result = await runValidation({
    scope: "packages", workspaceRoot,
    runner: (_command, args) => ({ status: args.includes("test") ? 1 : 0, stdout: "", stderr: "failure" })
  });
  assert.equal(result.status, "failure");
  assert.ok(result.counts.failed > 0);
  assert.ok(result.counts.passed > 0);
});
