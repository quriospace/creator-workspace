import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runValidation, createValidationPlan, parseValidationChecks, selectValidationChecks } from "../src/validation.mjs";
import * as publicApi from "../src/index.mjs";

test("package scripts opt into platform validation through creatorWorkspaceValidation", () => {
  assert.deepEqual(parseValidationChecks({ scripts: { test: "node --test" } }), []);
  assert.deepEqual(parseValidationChecks({
    scripts: { test: "node --test" },
    creatorWorkspaceValidation: {}
  }), [
    { id: "unit-tests", script: "test", required: true, tags: [] }
  ]);
  assert.deepEqual(parseValidationChecks({
    scripts: { test: "node --test" },
    creatorWorkspaceValidation: { checks: [] }
  }), [
    { id: "unit-tests", script: "test", required: true, tags: [] }
  ]);
  assert.deepEqual(parseValidationChecks({
    scripts: { verify: "node verify.mjs" },
    creatorWorkspaceValidation: {}
  }), []);
  assert.throws(() => parseValidationChecks({ creatorWorkspaceValidation: null }), /must be an object/);
  assert.throws(() => parseValidationChecks({ creatorWorkspaceValidation: false }), /must be an object/);
  assert.throws(() => parseValidationChecks({ creatorWorkspaceValidation: [] }), /must be an object/);
  assert.throws(() => parseValidationChecks({ creatorWorkspaceValidation: { checks: {} } }), /checks must be an array/);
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
  const live = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "live" });
  assert.deepEqual(pre.checks.map(check => check.checkId), [
    "application-contract", "unit-tests", "application-build"
  ]);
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
  assert.deepEqual(execution.results.map(check => check.status), ["passed", "passed"]);
  assert.deepEqual(execution.selected, ["idea-garden"]);
  assert.deepEqual(execution.inventory.applications.selected.map(item => item.id), ["idea-garden"]);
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
    "application-contract", "unit-tests", "application-build"
  ]);
  assert.deepEqual(executionOrder, ["test", "build"]);
  assert.deepEqual(orderedExecution.results.map(check => check.status), ["passed", "passed", "failed"]);
  assert.match(orderedExecution.results[2].diagnostic, /Application build failed with exit code 1/);
  const pathExecution = await runValidation({
    scope: "apps", workspaceRoot, appId: "packages/apps/idea-garden", phase: "pre", includeBuild: false,
    environment: { PATH: "/safe/bin", HOME: "/safe/home" },
    runner: () => ({ status: 0, stdout: "", stderr: "" })
  });
  assert.deepEqual(pathExecution.selected, ["idea-garden"]);
  assert.deepEqual(pathExecution.results.map(check => check.checkId), ["application-contract", "unit-tests"]);
  assert.deepEqual(pathExecution.results.map(check => check.status), ["passed", "passed"]);
  assert.deepEqual(live.checks.map(check => check.checkId), ["live-tests"]);
  await assert.rejects(createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "post" }), /phase must be pre/);
});

test("package validation excludes packages without explicit opt-in", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-opt-in-"));
  try {
    await mkdir(path.join(root, "packages", "opted-in"), { recursive: true });
    await mkdir(path.join(root, "packages", "ordinary"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    for (const name of ["opted-in", "ordinary"]) {
      const manifest = {
        name: "@fixture/" + name,
        version: "1.0.0",
        scripts: { test: "node test.mjs" }
      };
      if (name === "opted-in") manifest.creatorWorkspaceValidation = {};
      await writeFile(path.join(root, "packages", name, "package.json"), JSON.stringify(manifest));
    }

    const plan = await createValidationPlan({ scope: "packages", workspaceRoot: root });
    assert.deepEqual(plan.checks.map(check => check.checkId), ["unit-tests"]);
    assert.equal(plan.checks[0].ownerId, "@fixture/opted-in");
    assert.deepEqual(plan.inventory.packages.discovered.map(item => item.id), [
      "@fixture/opted-in", "@fixture/ordinary"
    ]);
    assert.deepEqual(plan.inventory.packages.eligible.map(item => item.id), ["@fixture/opted-in"]);
    assert.deepEqual(plan.inventory.packages.excluded.map(item => item.id), ["@fixture/ordinary"]);
    assert.match(plan.inventory.packages.excluded[0].reason, /not opted in/);

    const calls = [];
    const result = await runValidation({
      scope: "packages",
      workspaceRoot: root,
      environment: { PATH: "/safe/bin", HOME: "/safe/home" },
      runner(command, args, options) {
        calls.push(options.cwd);
        return { status: 0, stdout: "", stderr: "" };
      }
    });
    assert.deepEqual(result.selected, ["@fixture/opted-in"]);
    assert.deepEqual(result.results.map(check => check.ownerId), ["@fixture/opted-in"]);
    assert.equal(result.inventory.checks.planned.length, 1);
    assert.equal(result.inventory.checks.executed.length, 1);
    assert.equal(result.inventory.packages.excluded[0].id, "@fixture/ordinary");
    assert.equal(calls.length, 1);
    assert.equal(calls[0], path.join(root, "packages", "opted-in"));

    const targetedPlan = await createValidationPlan({
      scope: "packages",
      workspaceRoot: root,
      packageId: "@fixture/ordinary"
    });
    assert.equal(targetedPlan.checks.length, 1);
    assert.equal(targetedPlan.checks[0].status, "skipped");
    assert.deepEqual(targetedPlan.inventory.packages.selected.map(item => item.id), ["@fixture/ordinary"]);
    assert.deepEqual(targetedPlan.inventory.packages.excluded.map(item => item.id), ["@fixture/ordinary"]);
    assert.equal(targetedPlan.inventory.checks.executed.length, 0);
    assert.equal(targetedPlan.checks[0].checkId, "validation-opt-in");

    let targetedCalls = 0;
    const targetedResult = await runValidation({
      scope: "packages",
      workspaceRoot: root,
      packageId: "@fixture/ordinary",
      environment: { PATH: "/safe/bin", HOME: "/safe/home" },
      runner() {
        targetedCalls += 1;
        return { status: 0, stdout: "", stderr: "" };
      }
    });
    assert.equal(targetedResult.status, "success");
    assert.equal(targetedResult.counts.skipped, 1);
    assert.deepEqual(targetedResult.selected, []);
    assert.equal(targetedCalls, 0);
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

test("validation package exposes only supported coordination and workflow entry points", () => {
  assert.deepEqual(Object.keys(publicApi).sort(), [
    "createValidationPlan", "runLiveValidation", "runLocalValidation", "runValidation", "runValidationStage"
  ]);
});
