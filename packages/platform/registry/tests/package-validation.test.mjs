import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import * as registryApi from "../src/index.mjs";
import {
  discoverValidationPackages,
  getValidationChecks,
  selectValidationPackages
} from "../src/index.mjs";

const root = path.resolve(import.meta.dirname, "../../../..");
const items = await discoverValidationPackages({ workspaceRoot: root });

test("every package explicitly declares its validation groups", () => {
  for (const record of items) {
    assert.ok(record.manifest.creatorWorkspaceValidation, record.relative);
    assert.ok(record.manifest.creatorWorkspaceValidation.groups.must.length, record.relative);
  }
});

test("package discovery rejects inferred validation defaults", async () => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), "cw-validation-contract-"));
  try {
    const directory = path.join(workspace, "packages", "example");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "package.json"), JSON.stringify({
      name: "@example/missing-validation",
      scripts: { test: "node --test" }
    }));
    await assert.rejects(
      discoverValidationPackages({ workspaceRoot: workspace }),
      /creatorWorkspaceValidation declaration is required/
    );
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test("packages declare mandatory test scripts", () => {
  assert.ok(items.length >= 20);
  for (const record of items) assert.ok(record.validation.groups.must.length, record.relative);
});

test("default validation selection includes every package", () => {
  assert.equal(selectValidationPackages(items).length, items.length);
});

test("package targeting and default full selection are deterministic", () => {
  assert.equal(selectValidationPackages(items).length, items.length);
  const selected = selectValidationPackages(items, { packageId: "@creator-workspace/platform-contracts" });
  assert.ok(selected.some(record => record.id === "@creator-workspace/platform-contracts"));
});

test("all validation checks are derived and deduplicated across arbitrary named groups", () => {
  const record = { validation: { groups: { must: ["test", "build"], browser: ["test:browser"], audit: ["audit", "test"] }, all: ["test", "build", "test:browser", "audit"] } };
  assert.deepEqual(getValidationChecks(record, "all"), ["test", "build", "test:browser", "audit"]);
  assert.deepEqual(getValidationChecks(record, "audit"), ["audit", "test"]);
  assert.throws(() => getValidationChecks(record, "missing"), /Unknown validation group/);
});
