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
    await assert.rejects(resolveApplication({ workspaceRoot: root, selector: "../outside" }), /inside a registered workspace/);
  } finally { await rm(root, { recursive: true, force: true }); }
});


test("combines applications from the current workspace and recursively declared workspaces", async () => {
  const primary = await mkdtemp(path.join(os.tmpdir(), "cw-primary-"));
  const shared = await mkdtemp(path.join(os.tmpdir(), "cw-shared-"));
  const extension = await mkdtemp(path.join(os.tmpdir(), "cw-extension-"));
  try {
    await createApp(primary, "apps/local-app", "local-app");
    await createApp(shared, "packages/apps/idea-garden", "idea-garden");
    await createApp(extension, "apps/extension-app", "extension-app");
    await writeFile(path.join(primary, "creator-workspace.config.json"), JSON.stringify({
      workspaces: [path.relative(primary, shared)]
    }));
    await writeFile(path.join(shared, "creator-workspace.config.json"), JSON.stringify({
      workspaces: [path.relative(shared, extension), path.relative(shared, primary)]
    }));

    const applications = await discoverApplications({ workspaceRoot: primary });
    assert.deepEqual(applications.map(app => app.application.id), ["extension-app", "idea-garden", "local-app"]);
    assert.equal(applications.find(app => app.application.id === "local-app").workspaceRoot, await realpath(primary));
    assert.equal(applications.find(app => app.application.id === "idea-garden").workspaceRoot, await realpath(shared));
    assert.equal(applications.find(app => app.application.id === "extension-app").workspaceRoot, await realpath(extension));
    assert.equal((await resolveApplication({ workspaceRoot: primary, selector: "idea-garden" })).root,
      await realpath(path.join(shared, "packages/apps/idea-garden")));
    assert.equal((await resolveApplication({ workspaceRoot: primary, selector: "apps/extension-app" })).application.id, "extension-app");
  } finally {
    await rm(primary, { recursive: true, force: true });
    await rm(shared, { recursive: true, force: true });
    await rm(extension, { recursive: true, force: true });
  }
});

test("rejects duplicate application IDs across workspaces and invalid workspace references", async () => {
  const primary = await mkdtemp(path.join(os.tmpdir(), "cw-primary-"));
  const shared = await mkdtemp(path.join(os.tmpdir(), "cw-shared-"));
  try {
    await createApp(primary, "apps/one", "duplicate");
    await createApp(shared, "apps/two", "duplicate");
    await writeFile(path.join(primary, "creator-workspace.config.json"), JSON.stringify({
      workspaces: [path.relative(primary, shared)]
    }));
    await assert.rejects(discoverApplications({ workspaceRoot: primary }), /Duplicate application ID discovered: duplicate/);

    await writeFile(path.join(primary, "creator-workspace.config.json"), JSON.stringify({ workspaces: ["missing-workspace"] }));
    await assert.rejects(discoverApplications({ workspaceRoot: primary }), /Additional workspace must be an existing real directory/);

    await writeFile(path.join(primary, "creator-workspace.config.json"), JSON.stringify({ workspaces: ["../shared", "../shared"] }));
    await assert.rejects(discoverApplications({ workspaceRoot: primary }), /must not contain duplicate paths/);
  } finally {
    await rm(primary, { recursive: true, force: true });
    await rm(shared, { recursive: true, force: true });
  }
});

test("workspace discovery is deterministic and deduplicates cycles", async () => {
  const primary = await mkdtemp(path.join(os.tmpdir(), "cw-primary-"));
  const shared = await mkdtemp(path.join(os.tmpdir(), "cw-shared-"));
  try {
    await createApp(primary, "apps/local", "local");
    await createApp(shared, "apps/shared", "shared");
    await writeFile(path.join(primary, "creator-workspace.config.json"), JSON.stringify({
      workspaces: [path.relative(primary, shared)]
    }));
    await writeFile(path.join(shared, "creator-workspace.config.json"), JSON.stringify({
      workspaces: [path.relative(shared, primary)]
    }));
    const first = await discoverApplications({ workspaceRoot: primary });
    const second = await discoverApplications({ workspaceRoot: primary });
    assert.deepEqual(first.map(app => app.application.id), ["local", "shared"]);
    assert.deepEqual(second.map(app => app.application.id), first.map(app => app.application.id));
  } finally {
    await rm(primary, { recursive: true, force: true });
    await rm(shared, { recursive: true, force: true });
  }
});
