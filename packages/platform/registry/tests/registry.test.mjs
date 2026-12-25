import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, realpath, rm, writeFile, symlink } from "node:fs/promises";
import { discoverApplications, resolveApplication } from "../src/index.mjs";

const contract = id => ({
  name: "@example/" + id,
  version: "1.0.0",
  dependencies: { "@example/deployment": "1.0.0" },
  creatorWorkspace: {
    contractVersion: 2,
    id,
    artifact: { directory: "dist", entry: "index.html" },
    build: { command: "npm", args: ["run", "build"] },
    tests: { local: [], live: { preview: "./tests/live.mjs", production: "./tests/live.mjs" } },
    deployment: { provider: "@example/deployment", profiles: {
      preview: { configFile: "./wrangler.preview.jsonc" },
      production: { configFile: "./wrangler.jsonc" }
    } }
  }
});

async function createApp(root, relative, id) {
  const directory = path.join(root, relative);
  await mkdir(path.join(directory, "tests"), { recursive: true });
  await mkdir(path.join(directory, "dist"), { recursive: true });
  await writeFile(path.join(directory, "package.json"), JSON.stringify(contract(id)));
  await writeFile(path.join(directory, "tests/live.mjs"), "export function runLiveTests() { return { verified: true }; }");
  await writeFile(path.join(directory, "wrangler.preview.jsonc"), "{}");
  await writeFile(path.join(directory, "wrangler.jsonc"), "{}");
  await writeFile(path.join(directory, "dist/index.html"), "ok");
  return directory;
}

test("discovers direct applications from default roots and sorts by ID", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-registry-"));
  try {
    await createApp(root, "packages/apps/zeta", "zeta");
    await createApp(root, "packages/apps/alpha", "alpha");
    await mkdir(path.join(root, "packages/apps/not-an-app"), { recursive: true });
    assert.deepEqual((await discoverApplications({ workspaceRoot: root })).map(app => app.application.id), ["alpha", "zeta"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("discovers root-level apps and configured application roots", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-roots-"));
  try {
    await createApp(root, "services/catalog", "catalog");
    await writeFile(path.join(root, "creator-workspace.config.json"), JSON.stringify({ applications: { roots: ["services"] } }));
    assert.deepEqual((await discoverApplications({ workspaceRoot: root })).map(app => app.application.id), ["catalog"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rejects duplicate IDs, unsafe roots and symlinked application directories", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-registry-safe-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-registry-outside-"));
  try {
    await createApp(root, "apps/one", "duplicate");
    await createApp(root, "apps/two", "duplicate");
    await assert.rejects(discoverApplications({ workspaceRoot: root }), /Duplicate application ID/);
    await assert.rejects(discoverApplications({ workspaceRoot: root, applicationRoots: ["../outside"] }), /safe relative/);
    await createApp(outside, "linked", "linked");
    await symlink(path.join(outside, "linked"), path.join(root, "apps/linked"));
    await assert.rejects(discoverApplications({ workspaceRoot: root }), /symbolic links/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("resolves by ID or path and does not inspect unrelated broken manifests for direct paths", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-registry-select-"));
  try {
    const target = await createApp(root, "packages/apps/target", "target");
    const canonicalTarget = await realpath(target);
    assert.equal((await resolveApplication({ workspaceRoot: root, selector: "target" })).root, canonicalTarget);
    const broken = path.join(root, "packages/apps/unrelated");
    await mkdir(broken, { recursive: true });
    await writeFile(path.join(broken, "package.json"), "{invalid");
    assert.equal((await resolveApplication({ workspaceRoot: root, selector: "packages/apps/target" })).root, canonicalTarget);
    await assert.rejects(resolveApplication({ workspaceRoot: root, selector: "../outside" }), /inside the current workspace/);
  } finally { await rm(root, { recursive: true, force: true }); }
});


test("resolves an explicit application directory outside the platform workspace", async () => {
  const platformRoot = await mkdtemp(path.join(os.tmpdir(), "cw-platform-root-"));
  const appRepository = await mkdtemp(path.join(os.tmpdir(), "cw-independent-app-"));
  try {
    const target = await createApp(appRepository, ".", "independent");
    const resolved = await resolveApplication({ workspaceRoot: platformRoot, applicationDirectory: target });
    assert.equal(resolved.application.id, "independent");
    assert.equal(resolved.root, await realpath(target));
    assert.notEqual(resolved.root, await realpath(platformRoot));
  } finally {
    await rm(platformRoot, { recursive: true, force: true });
    await rm(appRepository, { recursive: true, force: true });
  }
});

test("rejects missing, invalid and conflicting explicit application directories", async () => {
  const platformRoot = await mkdtemp(path.join(os.tmpdir(), "cw-platform-root-"));
  const invalid = await mkdtemp(path.join(os.tmpdir(), "cw-not-an-app-"));
  try {
    await assert.rejects(resolveApplication({
      workspaceRoot: platformRoot,
      applicationDirectory: path.join(invalid, "missing")
    }), /existing real directory/);
    await assert.rejects(resolveApplication({
      workspaceRoot: platformRoot,
      applicationDirectory: invalid
    }), /does not contain a valid Creator Workspace application manifest/);
    await assert.rejects(resolveApplication({
      workspaceRoot: platformRoot,
      selector: "one",
      applicationDirectory: invalid
    }), /either --app or --app-dir/);
  } finally {
    await rm(platformRoot, { recursive: true, force: true });
    await rm(invalid, { recursive: true, force: true });
  }
});
