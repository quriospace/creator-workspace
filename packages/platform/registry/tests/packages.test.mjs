import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import os from "node:os";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { discoverPackages, resolvePackage, selectPackages } from "../src/packages.mjs";


const root = path.resolve(import.meta.dirname, "../../../..");
const items = await discoverPackages({ workspaceRoot: root });

test("registry discovers all package manifests and classifies app packages separately", () => {
  assert.ok(items.length >= 20);
  assert.ok(items.some(record => record.entityType === "app"));
  assert.ok(items.some(record => record.entityType === "package"));
});

test("all ordinary packages are validated without requiring an opt-in declaration", () => {
  const packages = selectPackages(items);
  assert.ok(packages.length >= 18);
  for (const record of packages) {
    assert.equal(record.entityType, "package", record.relative);
    assert.ok(record.manifest.name, record.relative);
    assert.ok(record.manifest.version, record.relative);
  }
});

test("package targeting selects only the requested package unless dependents are explicitly included", () => {
  const selected = selectPackages(items, { packageId: "@creator-workspace/platform-contracts" });
  assert.deepEqual(selected.map(record => record.id), ["@creator-workspace/platform-contracts"]);
  assert.ok(selected.every(record => record.entityType === "package"));
  const expanded = selectPackages(items, { packageId: "@creator-workspace/platform-contracts", includeDependents: true });
  assert.ok(expanded.length >= selected.length);
});

test("registry returns manifest declarations without interpreting validation policy", () => {
  const record = items.find(item => item.manifest.creatorWorkspaceValidation);
  assert.ok(record);
  assert.ok(Array.isArray(record.manifest.creatorWorkspaceValidation.checks));
  assert.equal("validation" in record, false);
});
test("packages without opt-in declarations still enter package validation with no custom checks", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-default-"));
  try {
    const directory = path.join(root, "packages", "plain");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "package.json"), JSON.stringify({ name: "@example/plain", version: "1.0.0", scripts: {} }));
    const [record] = await discoverPackages({ workspaceRoot: root });
    assert.equal("validation" in record, false);
    assert.equal(selectPackages([record]).length, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("registry leaves validation declaration validation to platform-validation", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-invalid-"));
  try {
    const directory = path.join(root, "packages", "invalid");
    await mkdir(directory, { recursive: true });
    const declaration = { checks: [{ id: "bad", script: "missing", required: true }] };
    await writeFile(path.join(directory, "package.json"), JSON.stringify({
      name: "@example/invalid", version: "1.0.0", scripts: {}, creatorWorkspaceValidation: declaration
    }));
    const [record] = await discoverPackages({ workspaceRoot: root });
    assert.deepEqual(record.manifest.creatorWorkspaceValidation, declaration);
    assert.equal("validation" in record, false);
  } finally { await rm(root, { recursive: true, force: true }); }
});
