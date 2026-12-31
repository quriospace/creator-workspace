import assert from "node:assert/strict";
import test from "node:test";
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
  assert.throws(() => parseValidationChecks({ scripts: { test: "x" }, creatorWorkspaceValidation: { checks: [{ id: "unit-tests", script: "test", required: false, tags: ["optional"] }] } }), /always a required/);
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
  const live = await createValidationPlan({ scope: "apps", workspaceRoot, appId: "idea-garden", phase: "live" });
  assert.ok(pre.checks.some(check => check.checkId === "application-build"));
  assert.ok(pre.checks.some(check => check.checkId === "unit-tests"));
  assert.ok(!post.checks.some(check => check.checkId === "application-build"));
  assert.ok(!post.checks.some(check => check.checkId === "unit-tests"));
  assert.ok(live.checks.some(check => check.checkId === "live-tests" && check.executor === "live"));
});
