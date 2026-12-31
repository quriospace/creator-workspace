import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runValidation } from "../src/validation.mjs";
import { createValidationPlan, parseValidationChecks, selectValidationChecks } from "../src/validation.mjs";

test("infers scripts.test as required unit tests without requiring a declaration", () => {
  assert.deepEqual(parseValidationChecks({ scripts: { test: "node --test" } }), [{ id: "unit-tests", script: "test", executor: "script", required: true, phase: "pre", tags: [] }]);
});

test("validates executor, phase, tags and optional-check policy", () => {
  const checks = parseValidationChecks({ scripts: { test: "node --test", browser: "node browser.mjs", audit: "node audit.mjs" }, creatorWorkspaceValidation: { checks: [
    { id: "browser-tests", script: "browser", required: false, tags: ["browser"], phase: "post" },
    { id: "audit", script: "audit", required: true, phase: "both" }
  ] } });
  assert.deepEqual(selectValidationChecks({ validation: checks }, { phase: "pre" }).map(x => x.id), ["unit-tests", "audit"]);
  assert.deepEqual(selectValidationChecks({ validation: checks }, { phase: "post", tags: ["browser"] }).map(x => x.id), ["browser-tests", "audit"]);
  assert.throws(() => parseValidationChecks({ scripts: { test: "x", other: "y" }, creatorWorkspaceValidation: { checks: [{ id: "bad", script: "other", required: true, executor: "shell" }] } }), /script executor/);
  assert.throws(() => parseValidationChecks({ scripts: { test: "x" }, creatorWorkspaceValidation: { checks: [{ id: "unit-tests", script: "test", required: false, tags: ["optional"] }] } }), /unit-tests is reserved/);
  assert.throws(() => parseValidationChecks({ scripts: { test: "x", verify: "y" }, creatorWorkspaceValidation: { checks: [{ id: "unit-tests", script: "verify", required: true }] } }), /unit-tests is reserved/);
  assert.throws(() => parseValidationChecks({ scripts: {}, creatorWorkspaceValidation: { checks: [{ id: "missing", script: "none", required: true }] } }), /existing script/);
});

test("required checks are selected by default and optional checks are additive by tags", () => {
  const checks = parseValidationChecks({ scripts: { test: "x", browser: "y" }, creatorWorkspaceValidation: { checks: [{ id: "browser", script: "browser", required: false, tags: ["browser"] }] } });
  assert.deepEqual(selectValidationChecks({ validation: checks }).map(x => x.id), ["unit-tests"]);
  assert.deepEqual(selectValidationChecks({ validation: checks }, { tags: ["browser"] }).map(x => x.id), ["unit-tests", "browser"]);
  assert.deepEqual(selectValidationChecks({ validation: checks }, { all: true }).map(x => x.id), ["unit-tests", "browser"]);
});

test("application validation plans distinguish pre, post and live lifecycle checks", async () => {
  const workspaceRoot = new URL("../../../../", import.meta.url).pathname;
  const pre = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "pre" });
  const post = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "post" });
  const noBuild = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "pre", includeBuild: false });
  const live = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "live" });
  assert.ok(pre.checks.some(check => check.checkId === "application-build"));
  assert.ok(!noBuild.checks.some(check => check.checkId === "application-build"));
  assert.ok(noBuild.checks.some(check => check.checkId === "application-contract"));
  assert.ok(pre.checks.some(check => check.id === "unit-tests"));
  assert.ok(!post.checks.some(check => check.checkId === "application-build"));
  assert.ok(!post.checks.some(check => check.checkId === "unit-tests"));
  assert.ok(live.checks.some(check => check.checkId === "live-tests" && check.executor === "live"));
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
    assert.deepEqual(plan.checks.map(check => check.checkId || check.id), ["package-contract", "verify", "package-contract", "verify"]);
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
    assert.deepEqual(result.results.map(item => item.ownerId), [
      "@fixture/a-package", "@fixture/a-package", "@fixture/b-package", "@fixture/b-package"
    ]);
    assert.deepEqual(result.results.map(item => item.status), ["passed", "failed", "passed", "passed"]);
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
