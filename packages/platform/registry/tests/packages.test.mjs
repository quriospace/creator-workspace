import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import os from "node:os";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { discoverPackages, resolvePackage, selectPackages } from "../src/packages.mjs";
import { selectValidationChecks } from "../src/validation.mjs";


const root = path.resolve(import.meta.dirname, "../../../..");
const items = await discoverPackages({ workspaceRoot: root });

test("registry discovers all package manifests and classifies app packages separately", () => {
  assert.ok(items.length >= 20);
  assert.ok(items.some(record => record.entityType === "app"));
  assert.ok(items.some(record => record.entityType === "package"));
  for (const record of items) assert.ok(Array.isArray(record.validation), record.relative);
});

test("all ordinary packages are validated without requiring an opt-in declaration", () => {
  const packages = selectPackages(items);
  assert.ok(packages.length >= 18);
  for (const record of packages) {
    assert.equal(record.entityType, "package", record.relative);
    assert.ok(record.manifest.name, record.relative);
    assert.ok(record.manifest.version, record.relative);
    assert.ok(record.validation.some(check => check.required), record.relative);
  }
});

test("package targeting selects only the requested package unless dependents are explicitly included", () => {
  const selected = selectPackages(items, { packageId: "@creator-workspace/platform-contracts" });
  assert.deepEqual(selected.map(record => record.id), ["@creator-workspace/platform-contracts"]);
  assert.ok(selected.every(record => record.entityType === "package"));
  const expanded = selectPackages(items, { packageId: "@creator-workspace/platform-contracts", includeDependents: true });
  assert.ok(expanded.length >= selected.length);
});

test("required checks are default and optional tags add checks", () => {
  const record = items.find(item => item.entityType === "app");
  assert.ok(record);
  assert.ok(record.validation.some(check => !check.required && check.tags.includes("live")));
  assert.deepEqual(selectValidationChecks(record).map(check => check.id), ["unit-tests"]);
  assert.ok(selectValidationChecks(record, { tags: ["live"] }).some(check => check.id === "live-preview"));
  assert.equal(selectValidationChecks(record, { all: true }).length, record.validation.length);
});


async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-registry-"));
  const create = async (relative, name, dependencies = {}, appId) => {
    const dir = path.join(root, relative);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "package.json"), JSON.stringify({
      name, version: "1.0.0", dependencies,
      scripts: { test: "node -e \"process.exit(0)\"", browser: "node -e \"process.exit(0)\"" },
      ...(appId ? { creatorWorkspaceApp: { id: appId } } : {}),
      creatorWorkspaceValidation: { checks: [
        { id: "unit-tests", script: "test", required: true },
        { id: "browser-tests", script: "browser", required: false, tags: ["browser"] }
      ] }
    }));
    return dir;
  };
  return { root, create };
}

test("package discovery classifies application packages without treating their checks as package checks", async () => {
  const { root, create } = await fixture();
  try {
    await create("packages/base", "@example/base");
    await create("packages/middle", "@example/middle", { "@example/base": "1.0.0" });
    await create("packages/apps/app", "@example/app", { "@example/middle": "1.0.0" }, "demo-app");
    const records = await discoverPackages({ workspaceRoot: root });
    assert.equal(records.length, 3);
    assert.equal(records.find(item => item.id === "@example/app").entityType, "app");
    const packages = selectPackages(records);
    assert.deepEqual(packages.map(item => item.id), ["@example/base", "@example/middle"]);
    assert.deepEqual(selectPackages(records, { packageId: "@example/base" }).map(item => item.id), ["@example/base"]);
    assert.deepEqual(selectPackages(records, { packageId: "@example/base", includeDependents: true }).map(item => item.id), ["@example/base", "@example/middle"]);
    assert.throws(() => selectPackages(records, { packageId: "demo-app" }), /Unknown package ID/);
    assert.equal((await resolvePackage({ workspaceRoot: root, selector: "@example/base", packages: records })).id, "@example/base");
    await assert.rejects(resolvePackage({ workspaceRoot: root, selector: "missing", packages: records }), /No Creator Workspace package matches/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("required checks run by default and tagged optional checks are additive", async () => {
  const { root, create } = await fixture();
  try {
    await create("packages/a", "@example/a");
    const [record] = (await discoverPackages({ workspaceRoot: root })).filter(item => item.entityType === "package");
    assert.deepEqual(selectValidationChecks(record).map(item => item.id), ["unit-tests"]);
    assert.deepEqual(selectValidationChecks(record, { tags: ["browser"] }).map(item => item.id), ["unit-tests", "browser-tests"]);
    assert.deepEqual(selectValidationChecks(record, { all: true }).map(item => item.id), ["unit-tests", "browser-tests"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("packages without opt-in declarations still enter package validation with no custom checks", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-default-"));
  try {
    const directory = path.join(root, "packages", "plain");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "package.json"), JSON.stringify({ name: "@example/plain", version: "1.0.0", scripts: {} }));
    const [record] = await discoverPackages({ workspaceRoot: root });
    assert.deepEqual(record.validation, []);
    assert.equal(selectPackages([record]).length, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("invalid validation check declarations are rejected", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-invalid-"));
  try {
    const directory = path.join(root, "packages", "invalid");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "package.json"), JSON.stringify({
      name: "@example/invalid", version: "1.0.0", scripts: { test: "node -e 0" },
      creatorWorkspaceValidation: { checks: [{ id: "bad", script: "missing", required: true }] }
    }));
    await assert.rejects(discoverPackages({ workspaceRoot: root }), /existing package.json script/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
