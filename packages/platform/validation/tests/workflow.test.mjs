import assert from "node:assert/strict";
import test from "node:test";
import { runLiveValidation, runLocalValidation } from "../src/workflow.mjs";

test("validation adapter exposes local and live execution entry points", () => {
  assert.equal(typeof runLocalValidation, "function");
  assert.equal(typeof runLiveValidation, "function");
});
