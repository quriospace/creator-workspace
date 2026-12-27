import assert from "node:assert/strict";
import test from "node:test";
import { parseValidationChecks, selectValidationChecks } from "../src/validation.mjs";

const manifest = {
  scripts: { test: "node test.mjs", browser: "node browser.mjs", deploy: "node deploy.mjs" },
  creatorWorkspaceValidation: { checks: [
    { id: "unit-tests", script: "test", required: true },
    { id: "browser-tests", script: "browser", required: false, tags: ["browser"] },
    { id: "deploy-preview", script: "deploy", required: false, tags: ["deploy", "preview"] }
  ] }
};

test("parses and validates declared validation checks", () => {
  const checks = parseValidationChecks(manifest);
  assert.deepEqual(checks.map(check => check.id), ["unit-tests", "browser-tests", "deploy-preview"]);
  assert.equal(checks[0].required, true);
  assert.ok(Object.isFrozen(checks));
  assert.ok(Object.isFrozen(checks[0].tags));
});

test("selects required checks by default and adds checks matching all requested tags", () => {
  const record = { validation: parseValidationChecks(manifest) };
  assert.deepEqual(selectValidationChecks(record).map(check => check.id), ["unit-tests"]);
  assert.deepEqual(selectValidationChecks(record, { tags: ["deploy", "preview"] }).map(check => check.id), ["unit-tests", "deploy-preview"]);
  assert.deepEqual(selectValidationChecks(record, { tags: ["browser", "preview"] }).map(check => check.id), ["unit-tests"]);
  assert.deepEqual(selectValidationChecks(record, { all: true }).map(check => check.id), ["unit-tests", "browser-tests", "deploy-preview"]);
});

test("rejects malformed declarations and references to missing scripts", () => {
  assert.throws(() => parseValidationChecks({ scripts: {}, creatorWorkspaceValidation: { checks: [{ id: "missing-script", script: "missing", required: true }] } }), /existing package.json script/);
  assert.throws(() => parseValidationChecks({ scripts: { test: "node test.mjs" }, creatorWorkspaceValidation: { checks: [{ id: "unit-tests", script: "test" }] } }), /required boolean/);
});

test("entities without declarations have no custom validation checks", () => {
  assert.deepEqual(parseValidationChecks({ scripts: {} }), []);
});

test("infers the required unit-test check from scripts.test", () => {
  assert.deepEqual(parseValidationChecks({ scripts: { test: "node --test" } }), [
    { id: "unit-tests", script: "test", required: true, tags: [] }
  ]);
  assert.deepEqual(parseValidationChecks({
    scripts: { test: "node --test", browser: "node browser.mjs" },
    creatorWorkspaceValidation: { checks: [{ id: "browser-tests", script: "browser", required: false, tags: ["browser"] }] }
  }).map(check => check.id), ["unit-tests", "browser-tests"]);
});
