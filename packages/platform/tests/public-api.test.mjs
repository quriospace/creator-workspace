import assert from "node:assert/strict";
import test from "node:test";
import {
  APPLICATION_CONTRACT_VERSION,
  lifecycleStages,
  readApplicationManifest,
  resolveApplicationCapabilities,
  runApplicationLifecycle,
  validateApplicationManifest
} from "@creator-workspace/platform";

test("platform package root exposes its supported public API", () => {
  assert.equal(APPLICATION_CONTRACT_VERSION, 1);
  assert.deepEqual(lifecycleStages, ["validate", "prepare", "build", "packageArtifact", "verify"]);
  for (const api of [
    readApplicationManifest,
    resolveApplicationCapabilities,
    runApplicationLifecycle,
    validateApplicationManifest
  ]) assert.equal(typeof api, "function");
});
