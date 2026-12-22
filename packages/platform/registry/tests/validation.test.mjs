import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import {
  discoverValidationPackages,
  getValidationChecks,
  selectAffectedValidationPackages
} from "../src/index.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-registry-"));
  const create = async (relative, name, dependencies = {}, groups = { must: ["test"], browser: [] }, appId) => {
    const dir = path.join(root, relative);
    await mkdir(dir, { recursive: true });
    const scripts = Object.fromEntries([...new Set(Object.values(groups).flat())].map(script => [script, "node -e \"process.exit(0)\""]));
    await writeFile(path.join(dir, "package.json"), JSON.stringify({
      name, version: "1.0.0", dependencies, scripts,
      ...(appId ? { creatorWorkspace: { id: appId } } : {}),
      creatorWorkspaceValidation: { watch: [], groups }
    }));
    return dir;
  };
  return { root, create };
}

test("package targeting includes the target and every transitive dependent", async () => {
  const { root, create } = await fixture();
  try {
    await create("packages/base", "@example/base");
    await create("packages/middle", "@example/middle", { "@example/base": "file:../base" });
    await create("packages/apps/app", "@example/app", { "@example/middle": "file:../../middle" }, { must: ["test"], browser: [] }, "demo-app");
    const packages = await discoverValidationPackages({ workspaceRoot: root });
    assert.deepEqual(selectAffectedValidationPackages(packages, [], { packageId: "@example/base" }).map(x => x.id),
      ["@example/app", "@example/base", "@example/middle"]);
    assert.deepEqual(selectAffectedValidationPackages(packages, [], { packageId: "demo-app" }).map(x => x.id),
      ["@example/app"]);
    assert.throws(() => selectAffectedValidationPackages(packages, [], { packageId: "missing" }), /Unknown package ID/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("changed scope can return no packages and skip dependent expansion", async () => {
  const { root, create } = await fixture();
  try {
    await create("packages/base", "@example/base");
    await create("packages/dependent", "@example/dependent", { "@example/base": "file:../base" });
    const packages = await discoverValidationPackages({ workspaceRoot: root });
    assert.deepEqual(selectAffectedValidationPackages(packages, [], { changedScope: true }), []);
    assert.deepEqual(selectAffectedValidationPackages(packages, ["packages/base/src/index.mjs"], { includeDependents: false }).map(x => x.id), ["@example/base"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("all checks are a deduplicated union of every declared tier", async () => {
  const { root, create } = await fixture();
  try {
    await create("packages/checks", "@example/checks", {}, {
      must: ["test", "build"], browser: ["test:browser"], audit: ["audit", "test"]
    });
    const [record] = await discoverValidationPackages({ workspaceRoot: root });
    assert.deepEqual(getValidationChecks(record, "all"), ["test", "build", "test:browser", "audit"]);
    await create("packages/invalid", "@example/invalid", {}, {
      must: ["test"], browser: [], all: ["test"]
    });
    await assert.rejects(discoverValidationPackages({ workspaceRoot: root }), /remove the declared all group/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("affected selection retains transitive dependency expansion and fails safe for unknown paths", async () => {
  const { root, create } = await fixture();
  try {
    await create("packages/base", "@example/base");
    await create("packages/dependent", "@example/dependent", { "@example/base": "file:../base" });
    const packages = await discoverValidationPackages({ workspaceRoot: root });
    assert.deepEqual(selectAffectedValidationPackages(packages, ["packages/base/src/index.mjs"]).map(x => x.id),
      ["@example/base", "@example/dependent"]);
    assert.equal(selectAffectedValidationPackages(packages, ["unowned.txt"]).length, 2);
  } finally { await rm(root, { recursive: true, force: true }); }
});
