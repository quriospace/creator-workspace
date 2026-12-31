import assert from "node:assert/strict";
import test from "node:test";
import { runLiveValidation, runLocalValidation, runValidationStage } from "../src/workflow.mjs";

test("validation exposes local, live and phase-specific workflow entry points", () => {
  assert.equal(typeof runLocalValidation, "function");
  assert.equal(typeof runLiveValidation, "function");
  assert.equal(typeof runValidationStage, "function");
});
