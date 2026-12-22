import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { validatePackages } from "../src/index.mjs";

const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");

test("orchestration validation can validate package declarations without executing package scripts", async () => {
  const result = await validatePackages({ workspaceRoot, contractsOnly: true });
  assert.equal(result.contractsOnly, true);
  assert.ok(result.packages.length >= 20);
});

test("orchestration validation rejects unsupported groups and ambiguous full/package targeting", async () => {
  await assert.rejects(validatePackages({ workspaceRoot, group: "unknown" }), /group must be a valid declared validation group or all/);
  await assert.rejects(validatePackages({ workspaceRoot, packageId: "@example/package", runAllPackages: true }), /mutually exclusive/);
  await assert.rejects(validatePackages({ workspaceRoot, scope: "changed" }), /requires exact base\/head revisions/);
  await assert.rejects(validatePackages({ workspaceRoot, base: "abc", head: "def" }), /only supported with changed scope/);
});
