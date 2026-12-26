import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { discoverValidationPackages, getValidationChecks, selectValidationPackages } from "../src/index.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-validation-registry-"));
  const create = async (relative, name, dependencies = {}, groups = { must: ["test"], browser: [] }, appId) => {
    const dir = path.join(root, relative);
    await mkdir(dir, { recursive: true });
    const scripts = Object.fromEntries([...new Set(Object.values(groups).flat())].map(script => [script, "node -e \"process.exit(0)\""]));
    await writeFile(path.join(dir, "package.json"), JSON.stringify({
      name, version: "1.0.0", dependencies, scripts,
      ...(appId ? { creatorWorkspaceApp: { id: appId } } : {}),
      creatorWorkspaceValidation: { groups }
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
    assert.deepEqual(selectValidationPackages(packages, { packageId: "@example/base" }).map(x => x.id),
      ["@example/app", "@example/base", "@example/middle"]);
    assert.deepEqual(selectValidationPackages(packages, { packageId: "demo-app" }).map(x => x.id), ["@example/app"]);
    assert.deepEqual(selectValidationPackages(packages, { packageId: "@example/base", includeDependents: false }).map(x => x.id), ["@example/base"]);
    assert.throws(() => selectValidationPackages(packages, { packageId: "missing" }), /Unknown package ID/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("default selection validates every package", async () => {
  const { root, create } = await fixture();
  try {
    await create("packages/a", "@example/a");
    await create("packages/b", "@example/b");
    const packages = await discoverValidationPackages({ workspaceRoot: root });
    assert.deepEqual(selectValidationPackages(packages).map(x => x.id), ["@example/a", "@example/b"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("all checks are a deduplicated union of every declared group", async () => {
  const { root, create } = await fixture();
  try {
    await create("packages/checks", "@example/checks", {}, { must: ["test", "build"], browser: ["test:browser"], audit: ["audit", "test"] });
    const [record] = await discoverValidationPackages({ workspaceRoot: root });
    assert.deepEqual(getValidationChecks(record, "all"), ["test", "build", "test:browser", "audit"]);
    await create("packages/invalid", "@example/invalid", {}, { must: ["test"], browser: [], all: ["test"] });
    await assert.rejects(discoverValidationPackages({ workspaceRoot: root }), /remove the declared all group/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
