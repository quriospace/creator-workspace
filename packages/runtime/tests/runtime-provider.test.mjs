import assert from "node:assert/strict";
import test from "node:test";
import { validateRuntimeProvider } from "../src/manifest-runtime.mjs";

const declaration = { provider: "@example/provider-data", schema: "app_data" };
const manifest = { name: "@example/provider-data", creatorWorkspaceProvider: { contractVersion: 2, id: "provider-data", runtime: { contractVersion: 1, exports: ["createRuntimeServices"], provides: ["data.store"] } } };
const module = { createRuntimeServices() {} };

test("runtime provider declarations require exact package, contract and explicit factory export", () => {
  assert.equal(validateRuntimeProvider(declaration, { manifest, module, exportName: "createRuntimeServices" }), module.createRuntimeServices);
  assert.throws(() => validateRuntimeProvider({ ...declaration, provider: "@example/other" }, { manifest, module, exportName: "createRuntimeServices" }), /does not match/);
  assert.throws(() => validateRuntimeProvider(declaration, { manifest: { ...manifest, creatorWorkspaceProvider: { ...manifest.creatorWorkspaceProvider, contractVersion: 1 } }, module, exportName: "createRuntimeServices" }), /contract v2/);
  assert.throws(() => validateRuntimeProvider(declaration, { manifest, module: {}, exportName: "createRuntimeServices" }), /missing declared runtime export/);
  assert.throws(() => validateRuntimeProvider(declaration, { manifest: { ...manifest, creatorWorkspaceProvider: { ...manifest.creatorWorkspaceProvider, runtime: { contractVersion: 1, exports: ["createRuntimeServices"] } } }, module, exportName: "createRuntimeServices" }), /unique runtime service names/);
});
