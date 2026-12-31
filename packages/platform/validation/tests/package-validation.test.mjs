import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import os from "node:os";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { createValidationPlan, runValidation } from "../src/index.mjs";
import { discoverPackages } from "@creator-workspace/platform-registry";
import { createPlatformEventBus } from "@creator-workspace/platform-foundation";

const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");

test("package plan includes executable checks for discovered packages", async () => {
  const plan = await createValidationPlan({ scope: "packages", workspaceRoot });
  assert.equal(plan.scope, "packages");
  assert.ok(plan.checks.some(item => item.checkId === "unit-tests" && item.required === true));
  assert.ok(!plan.checks.some(item => item.scope === "apps"));
});

test("default package validation runs required checks for discovered packages with a sanitized environment", async () => {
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
  assert.ok(calls.length > 0);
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

test("package targeting selects exactly one package", async () => {
  const calls = [];
  const result = await runValidation({
    scope: "packages", workspaceRoot, packageId: "@creator-workspace/platform-contracts",
    runner: (command, args) => { calls.push(args); return { status: 0, stdout: "", stderr: "" }; }
  });
  assert.deepEqual(result.selected, ["@creator-workspace/platform-contracts"]);
  assert.ok(calls.length > 0);
});

test("newly discovered packages with scripts.test are validated automatically", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-discovery-"));
  try {
    await mkdir(path.join(root, "packages", "with-test"), { recursive: true });
    await mkdir(path.join(root, "packages", "without-test"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "example-workspace", version: "1.0.0", private: true,
      creatorWorkspace: {
        contractVersion: 1, workspaces: [], applications: { roots: ["packages/apps", "apps"] }
      }
    }));
    await writeFile(path.join(root, "packages", "with-test", "package.json"), JSON.stringify({
      name: "@example/with-test", version: "1.0.0", scripts: { test: "node test.mjs" }
    }));
    await writeFile(path.join(root, "packages", "without-test", "package.json"), JSON.stringify({
      name: "@example/without-test", version: "1.0.0"
    }));
    const discovered = await discoverPackages({ workspaceRoot: root });
    assert.deepEqual(discovered.map(item => item.id), ["@example/with-test", "@example/without-test"]);
    const plan = await createValidationPlan({ scope: "packages", workspaceRoot: root });
    assert.deepEqual(plan.checks.map(item => [item.ownerId, item.checkId]), [
      ["@example/with-test", "unit-tests"]
    ]);
    const calls = [];
    const result = await runValidation({
      scope: "packages", workspaceRoot: root,
      runner: (...args) => {
        calls.push(args[2].cwd);
        return { status: 0, stdout: "", stderr: "" };
      }
    });
    assert.deepEqual(result.selected, ["@example/with-test", "@example/without-test"]);
    assert.deepEqual(result.results.map(item => item.checkId), ["unit-tests"]);
    assert.equal(result.status, "success");
    assert.equal(calls.length, 1);
    assert.equal(await realpath(calls[0]), await realpath(path.join(root, "packages", "with-test")));
    const emptyPlan = await createValidationPlan({
      scope: "packages", workspaceRoot: root, packageId: "@example/without-test"
    });
    assert.deepEqual(emptyPlan.checks, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("app plan composes inferred unit tests and builds with explicitly tagged live checks", async () => {
  const plan = await createValidationPlan({ scope: "apps", workspaceRoot, tags: ["live", "preview"] });
  assert.ok(plan.checks.some(item => item.checkId === "application-contract"));
  assert.ok(plan.checks.some(item => item.checkId === "unit-tests" && item.script === "test" && item.required === true));
  assert.ok(plan.checks.some(item => item.checkId === "application-build"));
  assert.ok(plan.checks.some(item => item.checkId === "live-preview" && item.required === false));
  assert.ok(plan.checks.some(item => item.checkId === "live-production" && item.status === "skipped"));
  assert.ok(plan.checks.some(item => item.checkId === "deploy-dry-run-preview" && item.status === "skipped"));
  assert.ok(plan.checks.filter(item => item.status === "skipped").every(item => item.reason));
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
    runner: (_command, _args, options) => ({ status: options.cwd.endsWith(path.join("platform", "validation")) ? 1 : 0, stdout: "", stderr: "failure" })
  });
  assert.equal(result.status, "failure");
  assert.ok(result.counts.failed > 0);
  assert.ok(result.counts.passed > 0);
});
