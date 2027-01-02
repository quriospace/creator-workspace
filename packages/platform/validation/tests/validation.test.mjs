import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runValidation, createValidationPlan, parseValidationChecks, selectValidationChecks } from "../src/validation.mjs";
import { createPlatformEventBus } from "@creator-workspace/platform-foundation";
import * as publicApi from "../src/index.mjs";

test("scripts.test is inferred without a validation declaration", () => {
  assert.deepEqual(parseValidationChecks({ scripts: { test: "node --test" } }), [
    { id: "unit-tests", script: "test", required: true, tags: [] }
  ]);
  assert.deepEqual(parseValidationChecks({ scripts: { verify: "node verify.mjs" } }), []);
  assert.deepEqual(parseValidationChecks({
    scripts: { test: "node --test" }, creatorWorkspaceValidation: { checks: [] }
  }), [{ id: "unit-tests", script: "test", required: true, tags: [] }]);
  assert.throws(() => parseValidationChecks({ creatorWorkspaceValidation: null }), /must be an object/);
  assert.throws(() => parseValidationChecks({ creatorWorkspaceValidation: false }), /must be an object/);
  assert.throws(() => parseValidationChecks({ creatorWorkspaceValidation: [] }), /must be an object/);
  assert.throws(() => parseValidationChecks({
    creatorWorkspaceValidation: { checks: {} }
  }), /checks must be an array/);
  for (const scripts of [null, false, [], "invalid"]) {
    assert.throws(() => parseValidationChecks({ scripts }), /scripts must be an object/);
  }
  for (const script of [null, false, "", "   ", {}]) {
    assert.throws(() => parseValidationChecks({ scripts: { test: script } }), /scripts.test must be a non-empty string/);
    assert.throws(() => parseValidationChecks({
      scripts: { verify: script },
      creatorWorkspaceValidation: { checks: [{ id: "verify", script: "verify", required: true }] }
    }), /invalid validation check/);
  }
  assert.throws(() => parseValidationChecks({
    creatorWorkspaceValidation: { check: [] }
  }), /unsupported creatorWorkspaceValidation properties: "check"; only checks is supported/);
  assert.throws(() => parseValidationChecks({
    creatorWorkspaceValidation: { checks: [], enabled: true }
  }), /unsupported creatorWorkspaceValidation properties: "enabled"; only checks is supported/);
});
test("validates the narrow declared-check shape and optional selection policy", () => {
  const checks = parseValidationChecks({
    scripts: { test: "node --test", browser: "node browser.mjs", audit: "node audit.mjs" },
    creatorWorkspaceValidation: { checks: [
      { id: "browser-tests", script: "browser", required: false, tags: ["browser"] },
      { id: "audit", script: "audit", required: true }
    ] }
  });
  assert.deepEqual(selectValidationChecks({ validation: checks }).map(check => check.id), ["unit-tests", "audit"]);
  assert.deepEqual(selectValidationChecks({ validation: checks }, { tags: ["browser"] }).map(check => check.id), ["unit-tests", "browser-tests", "audit"]);
  assert.deepEqual(selectValidationChecks({ validation: checks }, { all: true }).map(check => check.id), ["unit-tests", "browser-tests", "audit"]);
  assert.throws(() => parseValidationChecks({
    scripts: { verify: "node verify.mjs" },
    creatorWorkspaceValidation: { checks: [{ id: "verify", script: "verify", required: true, executor: "shell" }] }
  }), /invalid validation check/);
  assert.throws(() => parseValidationChecks({
    scripts: { verify: "node verify.mjs" },
    creatorWorkspaceValidation: { checks: [{ id: "verify", script: "verify", required: true, phase: "post" }] }
  }), /invalid validation check/);
  assert.throws(() => parseValidationChecks({
    scripts: { test: "x" },
    creatorWorkspaceValidation: { checks: [{ id: "unit-tests", script: "test", required: false, tags: ["optional"] }] }
  }), /unit-tests is reserved/);
  assert.throws(() => parseValidationChecks({
    scripts: { test: "x", verify: "y" },
    creatorWorkspaceValidation: { checks: [{ id: "unit-tests", script: "verify", required: true }] }
  }), /unit-tests is reserved/);
  assert.throws(() => parseValidationChecks({
    scripts: {},
    creatorWorkspaceValidation: { checks: [{ id: "missing", script: "none", required: true }] }
  }), /existing script/);
});

test("application validation plans contain only executable pre and live checks", async () => {
  const workspaceRoot = new URL("../../../../", import.meta.url).pathname;
  const pre = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "pre" });
  const noBuild = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "pre", includeBuild: false });
  const packageNameSelection = await createValidationPlan({
    scope: "apps", workspaceRoot, appId: "@creator-workspace/app-idea-garden",
    phase: "pre", includeBuild: false
  });
  assert.deepEqual(
    packageNameSelection.inventory.applications.filter(item => item.selected).map(item => item.id),
    ["idea-garden"]
  );
  const live = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "live" });
  assert.deepEqual(pre.checks.map(check => check.checkId), [
    "application-contract", "unit-tests", "live-preview", "live-production",
    "deploy-dry-run-preview", "deploy-dry-run-production", "application-build"
  ]);
  assert.deepEqual(pre.checks.slice(2, 6).map(check => check.status), [
    "skipped", "skipped", "skipped", "skipped"
  ]);
  const allChecks = await createValidationPlan({
    scope: "apps", workspaceRoot, appId: "idea-garden", phase: "pre", all: true
  });
  assert.deepEqual(allChecks.checks.map(check => check.checkId), [
    "application-contract", "unit-tests", "live-preview", "live-production",
    "deploy-dry-run-preview", "deploy-dry-run-production", "application-build"
  ]);
  assert.ok(allChecks.checks.slice(2, 6).every(check => check.executor === "script"));
  assert.ok(allChecks.checks.slice(2, 6).every(check => check.status === undefined));
  assert.ok(!noBuild.checks.some(check => check.checkId === "application-build"));
  assert.ok(noBuild.checks.some(check => check.checkId === "application-contract"));
  assert.ok(pre.checks.some(check => check.checkId === "unit-tests" && check.executor === "script"));
  const execution = await runValidation({
    scope: "apps", workspaceRoot, appId: "idea-garden", phase: "pre", includeBuild: false,
    environment: { PATH: "/safe/bin", HOME: "/safe/home" },
    runner: () => ({ status: 0, stdout: "", stderr: "" })
  });
  assert.deepEqual(
    execution.results.map(({ scope, workspaceId, ownerId, ownerPath, checkId, executor, required, phase, script, tags }) =>
      ({ scope, workspaceId, ownerId, ownerPath, checkId, executor, required, phase, script, tags })),
    noBuild.checks.map(({ scope, workspaceId, ownerId, ownerPath, checkId, executor, required, phase, script, tags }) =>
      ({ scope, workspaceId, ownerId, ownerPath, checkId, executor, required, phase, script, tags }))
  );
  assert.deepEqual(execution.results.map(check => check.status), [
    "passed", "passed", "skipped", "skipped", "skipped", "skipped"
  ]);
  assert.deepEqual(execution.selected, ["idea-garden"]);
  assert.deepEqual(execution.inventory.applications.filter(item => item.selected).map(item => item.id), ["idea-garden"]);
  assert.equal(execution.inventory.applications.length, 2);
  assert.equal(execution.inventory.applications.filter(item => item.selected).length, 1);
  assert.equal(execution.inventory.checks.executed.length, 2);
  const executionOrder = [];
  const orderedExecution = await runValidation({
    scope: "apps", workspaceRoot, appId: "idea-garden", phase: "pre",
    environment: { PATH: "/safe/bin", HOME: "/safe/home" },
    runner: (command, args) => {
      executionOrder.push(args.at(-1));
      return { status: args.at(-1) === "build" ? 1 : 0, stdout: "", stderr: "" };
    }
  });
  assert.deepEqual(orderedExecution.results.map(check => check.checkId), [
    "application-contract", "unit-tests", "live-preview", "live-production",
    "deploy-dry-run-preview", "deploy-dry-run-production", "application-build"
  ]);
  assert.deepEqual(executionOrder, ["test", "build"]);
  assert.deepEqual(orderedExecution.results.map(check => check.status), [
    "passed", "passed", "skipped", "skipped", "skipped", "skipped", "failed"
  ]);
  assert.match(orderedExecution.results[6].diagnostic, /Application build failed with exit code 1/);
  const pathExecution = await runValidation({
    scope: "apps", workspaceRoot, appId: "packages/apps/idea-garden", phase: "pre", includeBuild: false,
    environment: { PATH: "/safe/bin", HOME: "/safe/home" },
    runner: () => ({ status: 0, stdout: "", stderr: "" })
  });
  assert.deepEqual(pathExecution.selected, ["idea-garden"]);
  assert.deepEqual(pathExecution.results.map(check => check.checkId), [
    "application-contract", "unit-tests", "live-preview", "live-production",
    "deploy-dry-run-preview", "deploy-dry-run-production"
  ]);
  assert.deepEqual(pathExecution.results.map(check => check.status), [
    "passed", "passed", "skipped", "skipped", "skipped", "skipped"
  ]);
  assert.deepEqual(live.checks.map(check => check.checkId), ["live-tests"]);
  const identity = await createValidationPlan({
    scope: "apps", workspaceRoot, appId: "identity-hub", phase: "pre", all: true
  });
  assert.ok(identity.checks.some(check => check.checkId === "unit-tests" && check.required));
  assert.deepEqual(identity.checks.filter(check => check.executor === "script").map(check => check.checkId), [
    "unit-tests", "live-preview", "live-production",
    "deploy-dry-run-preview", "deploy-dry-run-production"
  ]);
  await assert.rejects(createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "post" }), /phase must be pre/);
});

test("workspace validation automatically runs the workspace root scripts.test", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-root-tests-"));
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-workspace", version: "1.0.0",
      scripts: { test: "node --test" },
      creatorWorkspace: { contractVersion: 1, workspaces: ["other"], applications: { roots: [] } }
    }));
    const other = path.join(root, "other");
    await mkdir(other, { recursive: true });
    await writeFile(path.join(other, "package.json"), JSON.stringify({
      name: "other-workspace", version: "1.0.0",
      scripts: { test: "node --test" },
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await mkdir(path.join(root, "packages", "with-test"), { recursive: true });
    await writeFile(path.join(root, "packages", "with-test", "package.json"), JSON.stringify({
      name: "@fixture/with-test", version: "1.0.0", scripts: { test: "node --test" }
    }));
    const plan = await createValidationPlan({ scope: "workspaces", workspaceRoot: root });
    const rootCheck = plan.checks.find(check => check.scope === "workspaces" && check.checkId === "unit-tests");
    assert.equal(rootCheck.executor, "script");
    assert.equal(rootCheck.ownerId, "fixture-workspace");
    assert.equal(rootCheck.ownerPath, ".");
    const livePlan = await createValidationPlan({ scope: "workspaces", workspaceRoot: root, phase: "live" });
    assert.equal(livePlan.checks.some(check => check.scope === "workspaces" && check.checkId === "unit-tests"), false);
    const calls = [];
    const result = await runValidation({
      scope: "workspaces", workspaceRoot: root,
      environment: { PATH: "/safe/bin", HOME: "/safe/home" },
      runner(command, args, options) {
        calls.push({ args, cwd: options.cwd });
        return { status: 0, stdout: "", stderr: "" };
      }
    });
    assert.equal(result.status, "success");
    assert.deepEqual(calls.map(call => call.args), [
      ["run", "test"], ["run", "test"], ["run", "test"]
    ]);
    assert.deepEqual(
      await Promise.all(calls.map(call => realpath(call.cwd))),
      await Promise.all([root, path.join(root, "packages", "with-test"), other].map(value => realpath(value)))
    );
    assert.deepEqual(
      result.results.filter(check => check.checkId === "unit-tests").map(check => check.scope),
      ["workspaces", "packages", "workspaces"]
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("package validation automatically discovers scripts.test without opt-in metadata", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-discovery-"));
  try {
    await mkdir(path.join(root, "packages", "with-test"), { recursive: true });
    await mkdir(path.join(root, "packages", "without-test"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(root, "packages", "with-test", "package.json"), JSON.stringify({
      name: "@fixture/with-test", version: "1.0.0", scripts: { test: "node test.mjs" }
    }));
    await writeFile(path.join(root, "packages", "without-test", "package.json"), JSON.stringify({
      name: "@fixture/without-test", version: "1.0.0"
    }));
    const plan = await createValidationPlan({ scope: "packages", workspaceRoot: root });
    assert.deepEqual(plan.checks.map(check => [check.ownerId, check.checkId]), [
      ["@fixture/with-test", "unit-tests"]
    ]);
    const calls = [];
    const result = await runValidation({
      scope: "packages", workspaceRoot: root,
      environment: { PATH: "/safe/bin", HOME: "/safe/home" },
      runner(command, args, options) {
        calls.push(options.cwd);
        return { status: 0, stdout: "", stderr: "" };
      }
    });
    assert.deepEqual(result.selected, ["@fixture/with-test", "@fixture/without-test"]);
    assert.deepEqual(result.results.map(check => check.checkId), ["unit-tests"]);
    assert.deepEqual(result.counts, { passed: 1, failed: 0, blocked: 0, skipped: 0 });
    assert.deepEqual(await Promise.all(calls.map(value => realpath(value))), [await realpath(path.join(root, "packages", "with-test"))]);
    const emptyPlan = await createValidationPlan({
      scope: "packages", workspaceRoot: root, packageId: "@fixture/without-test"
    });
    assert.deepEqual(emptyPlan.checks, []);
    const shortNamePlan = await createValidationPlan({
      scope: "packages", workspaceRoot: root, packageId: "with-test"
    });
    assert.deepEqual(shortNamePlan.inventory.packages.filter(item => item.selected).map(item => item.id), [
      "@fixture/with-test"
    ]);
    const shortNameResult = await runValidation({
      scope: "packages", workspaceRoot: root, packageId: "with-test",
      environment: { PATH: "/safe/bin", HOME: "/safe/home" },
      runner: () => ({ status: 0, stdout: "", stderr: "" })
    });
    assert.deepEqual(shortNameResult.selected, ["@fixture/with-test"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("unselected optional checks remain visible as skipped results", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-optional-"));
  try {
    await mkdir(path.join(root, "packages", "optional"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(root, "packages", "optional", "package.json"), JSON.stringify({
      name: "@fixture/optional", version: "1.0.0",
      scripts: { browser: "node browser.mjs" },
      creatorWorkspaceValidation: { checks: [
        { id: "browser-tests", script: "browser", required: false, tags: ["browser"] }
      ] }
    }));
    const plan = await createValidationPlan({ scope: "packages", workspaceRoot: root });
    assert.deepEqual(plan.checks.map(check => [check.checkId, check.status]), [["browser-tests", "skipped"]]);
    assert.match(plan.checks[0].reason, /not selected/);
    const result = await runValidation({ scope: "packages", workspaceRoot: root });
    assert.equal(result.status, "success");
    assert.deepEqual(result.counts, { passed: 0, failed: 0, blocked: 0, skipped: 1 });
    assert.equal(result.results[0].checkId, "browser-tests");
    assert.equal(result.results[0].status, "skipped");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("script checks use a restricted environment and isolate owner failures", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-isolation-"));
  try {
    await mkdir(path.join(root, "packages", "a-package"), { recursive: true });
    await mkdir(path.join(root, "packages", "b-package"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    for (const name of ["a-package", "b-package"]) {
      await writeFile(path.join(root, "packages", name, "package.json"), JSON.stringify({
        name: "@fixture/" + name, version: "1.0.0",
        scripts: { verify: "node verify.mjs" },
        creatorWorkspaceValidation: { checks: [{ id: "verify", script: "verify", required: false, tags: ["extended"] }] }
      }));
    }
    const plan = await createValidationPlan({ scope: "packages", workspaceRoot: root, tags: ["extended"] });
    assert.deepEqual(plan.checks.map(check => check.checkId || check.id), ["verify", "verify"]);
    const calls = [];
    const result = await runValidation({
      scope: "packages", workspaceRoot: root, tags: ["extended"],
      environment: { PATH: "/safe/bin", HOME: "/safe/home", CLOUDFLARE_API_TOKEN: "secret", CUSTOM_SECRET: "secret" },
      runner(command, args, options) {
        calls.push(options.env);
        if (options.cwd.endsWith("a-package")) throw new Error("owner failed");
        return { status: 0, stdout: "", stderr: "" };
      }
    });
    assert.equal(result.status, "failure");
    assert.deepEqual(result.results.map(item => item.checkId), plan.checks.map(check => check.checkId || check.id));
    assert.ok(plan.checks.every(check => check.executor === "script"));
    assert.deepEqual(result.results.map(item => item.ownerId), [
      "@fixture/a-package", "@fixture/b-package"
    ]);
    assert.deepEqual(result.results.map(item => item.status), ["failed", "passed"]);
    assert.equal(calls.length, 2);
    for (const environment of calls) {
      assert.equal(environment.CLOUDFLARE_API_TOKEN, undefined);
      assert.equal(environment.CUSTOM_SECRET, undefined);
      assert.equal(environment.NODE_ENV, "test");
      assert.equal(environment.NPM_CONFIG_USERCONFIG, "/dev/null");
      assert.match(environment.NPM_CONFIG_GLOBALCONFIG, /cw-validation-global-.*\.npmrc$/);
      assert.notEqual(environment.NPM_CONFIG_GLOBALCONFIG, environment.NPM_CONFIG_USERCONFIG);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("validation checks are child tasks with scoped output and actionable failure summaries", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-task-tree-"));
  const events = createPlatformEventBus();
  const recorded = [];
  const unsubscribe = events.subscribe(event => recorded.push(event));
  try {
    await mkdir(path.join(root, "packages", "broken"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(root, "packages", "broken", "package.json"), JSON.stringify({
      name: "@fixture/broken", version: "1.0.0", scripts: { test: "node --test" }
    }));
    const result = await runValidation({
      scope: "packages", workspaceRoot: root, events,
      environment: { PATH: "/safe/bin", HOME: "/safe/home" },
      runner: () => ({
        status: 1,
        stdout: "TAP version 13\nnot ok 1 - explains the failure\n  error: AssertionError: expected true\n",
        stderr: ""
      })
    });
    assert.equal(result.status, "failure");
    assert.match(result.results[0].diagnostic, /explains the failure/);
    assert.match(result.results[0].diagnostic, /AssertionError/);
    const started = recorded.find(event => event.type === "task.started");
    const failed = recorded.find(event => event.type === "task.failed");
    const output = recorded.find(event => event.type === "validation.check.output");
    assert.ok(started?.taskId);
    assert.equal(result.results[0].taskId, started.taskId);
    assert.equal(failed.taskId, started.taskId);
    assert.equal(output.taskId, started.taskId);
    assert.equal(failed.data.diagnostic, result.results[0].diagnostic);
  } finally {
    unsubscribe();
    events.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("validation package exposes only supported coordination and workflow entry points", () => {
  assert.deepEqual(Object.keys(publicApi).sort(), [
    "createValidationPlan", "runLiveValidation", "runLocalValidation", "runValidation", "runValidationStage"
  ]);
});
