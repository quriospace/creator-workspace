import assert from "node:assert/strict";
import test from "node:test";
import { validateRuntimeProvider } from "../src/manifest-runtime.mjs";

const declaration = { provider: "@example/provider-data", schema: "app_data" };
const manifest = { name: "@example/provider-data", creatorWorkspaceProvider: { contractVersion: 2, id: "provider-data", runtime: { contractVersion: 1, exports: ["createDataService"] } } };
const module = { createDataService() {} };

test("runtime provider declarations require exact package, contract and explicit factory export", () => {
  assert.equal(validateRuntimeProvider(declaration, { manifest, module, exportName: "createDataService" }), module.createDataService);
  assert.throws(() => validateRuntimeProvider({ ...declaration, provider: "@example/other" }, { manifest, module, exportName: "createDataService" }), /does not match/);
  assert.throws(() => validateRuntimeProvider(declaration, { manifest: { ...manifest, creatorWorkspaceProvider: { ...manifest.creatorWorkspaceProvider, contractVersion: 1 } }, module, exportName: "createDataService" }), /contract v2/);
  assert.throws(() => validateRuntimeProvider(declaration, { manifest, module: {}, exportName: "createDataService" }), /missing declared runtime export/);
});
