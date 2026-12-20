import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { validatePackages } from "../src/package-validation.mjs";

const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");

test("orchestration validation can validate package declarations without executing package scripts", async () => {
  const result = await validatePackages({ workspaceRoot, contractsOnly: true });
  assert.equal(result.contractsOnly, true);
  assert.ok(result.packages.length >= 20);
});

test("orchestration validation rejects unsupported tiers and ambiguous full/package targeting", async () => {
  await assert.rejects(validatePackages({ workspaceRoot, variant: "unknown" }), /variant must be must, browser or all/);
  await assert.rejects(validatePackages({ workspaceRoot, packageId: "@example/package", runAllPackages: true }), /mutually exclusive/);
});
