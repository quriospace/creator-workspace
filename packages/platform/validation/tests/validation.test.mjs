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
    assert.deepEqual(plan.checks.map(check => check.checkId), ["unit-tests", "validation-opt-in"]);
    assert.equal(plan.checks[1].status, "skipped");
    assert.match(plan.checks[1].reason, /not executed/);
    assert.equal(plan.checks[0].ownerId, "@fixture/opted-in");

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
    assert.deepEqual(result.results.map(check => check.ownerId), ["@fixture/opted-in", "@fixture/ordinary"]);
    assert.deepEqual(result.results.map(check => check.status), ["passed", "skipped"]);
    assert.equal(result.counts.skipped, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0], path.join(root, "packages", "opted-in"));

    const targetedPlan = await createValidationPlan({
      scope: "packages",
      workspaceRoot: root,
      packageId: "@fixture/ordinary"
    });
    assert.equal(targetedPlan.checks.length, 1);
    assert.equal(targetedPlan.checks[0].status, "blocked");
    assert.equal(targetedPlan.checks[0].checkId, "validation-opt-in");
    assert.match(targetedPlan.checks[0].reason, /explicit validation target is not opted in/);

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
    assert.equal(targetedResult.status, "failure");
    assert.equal(targetedResult.counts.blocked, 1);
    assert.deepEqual(targetedResult.selected, ["@fixture/ordinary"]);
    assert.equal(targetedCalls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("optional and empty package validation outcomes remain visible", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-empty-"));
  try {
    await mkdir(path.join(root, "packages", "optional"), { recursive: true });
    await mkdir(path.join(root, "packages", "empty"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(root, "packages", "optional", "package.json"), JSON.stringify({
      name: "@fixture/optional", version: "1.0.0",
      scripts: { browser: "node browser.mjs" },
      creatorWorkspaceValidation: {
        checks: [{ id: "browser-tests", script: "browser", required: false, tags: ["browser"] }]
      }
    }));
    await writeFile(path.join(root, "packages", "empty", "package.json"), JSON.stringify({
      name: "@fixture/empty", version: "1.0.0",
      creatorWorkspaceValidation: {}
    }));
    const plan = await createValidationPlan({ scope: "packages", workspaceRoot: root });
    assert.deepEqual(plan.checks.map(check => [check.ownerId, check.checkId, check.status]), [
      ["@fixture/empty", "validation-empty", "skipped"],
      ["@fixture/optional", "browser-tests", "skipped"]
    ]);
    assert.ok(plan.checks.every(check => check.reason));
    const result = await runValidation({
      scope: "packages", workspaceRoot: root,
      environment: { PATH: "/safe/bin", HOME: "/safe/home" }
    });
    assert.equal(result.status, "success");
    assert.deepEqual(result.counts, { passed: 0, failed: 0, blocked: 0, skipped: 2 });
    assert.deepEqual(result.results.map(check => check.reason), plan.checks.map(check => check.reason));
    const noPackages = await mkdtemp(path.join(os.tmpdir(), "cw-validation-no-packages-"));
    try {
      await writeFile(path.join(noPackages, "package.json"), JSON.stringify({
        name: "empty-workspace", version: "1.0.0",
        creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
      }));
      const emptyPlan = await createValidationPlan({ scope: "packages", workspaceRoot: noPackages });
      assert.equal(emptyPlan.checks.length, 1);
      assert.equal(emptyPlan.checks[0].checkId, "validation-empty");
      assert.equal(emptyPlan.checks[0].status, "skipped");
    } finally {
      await rm(noPackages, { recursive: true, force: true });
    }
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
