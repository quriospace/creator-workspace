import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { OPERATION_KINDS, validateOperationRequest } from "../src/index.mjs";

test("operation kinds describe implemented platform operations, not future CLI placeholders", () => {
  assert.deepEqual(OPERATION_KINDS, [
    "build",
    "test",
    "test:live",
    "deploy",
    "migrate:validate",
    "migrate:status",
    "migrate:plan",
    "migrate:apply"
  ]);
  for (const operation of ["deployment:status", "deployment:rollback"]) {
    assert.throws(
      () => validateOperationRequest({ operation, applicationDirectory: path.resolve(".") }),
      /unsupported operation/
    );
  }
});

test("migration requests do not require deployment profiles", () => {
  for (const operation of ["migrate:validate", "migrate:status", "migrate:plan", "migrate:apply"]) {
    assert.equal(validateOperationRequest({ operation, applicationDirectory: path.resolve(".") }).profile, undefined);
  }
});
