import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { discoverWorkspaces, resolveWorkspace } from "../src/workspaces.mjs";
import { discoverApplications, resolveApplication } from "../src/applications.mjs";

async function writeWorkspace(root, config = {}, name = path.basename(root)) {
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "@example/" + name, version: "1.0.0", creatorWorkspace: { contractVersion: 1, ...config }
  }));
}

const contract = id => ({
  name: "@example/" + id, version: "1.0.0", dependencies: { "@example/deployment": "1.0.0" },
  creatorWorkspaceApp: {
    contractVersion: 2, id, artifact: { directory: "dist", entry: "index.html" },
    build: { command: "npm", args: ["run", "build"] },
    tests: { local: [], live: { preview: "./tests/live.mjs", production: "./tests/live.mjs" } },
    deployment: { provider: "@example/deployment", profiles: {
      preview: { configFile: "./wrangler.preview.jsonc" }, production: { configFile: "./wrangler.jsonc" }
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

test("workspace discovery returns contract metadata and stable workspace-relative paths", async () => {
  const primary = await mkdtemp(path.join(os.tmpdir(), "cw-validation-primary-"));
  const shared = await mkdtemp(path.join(os.tmpdir(), "cw-validation-shared-"));
  try {
    await writeWorkspace(primary, { workspaces: [path.relative(primary, shared)] }, "primary");
    await writeWorkspace(shared, {}, "shared");
    const workspaces = await discoverWorkspaces({ workspaceRoot: primary });
    assert.deepEqual(workspaces.map(item => item.id), ["@example/primary", "@example/shared"]);
    assert.equal(workspaces.find(item => item.id === "@example/primary").workspacePath, ".");
    assert.equal(workspaces.find(item => item.id === "@example/shared").workspacePath, path.relative(primary, shared));
    assert.deepEqual(workspaces[0].contract.workspaces, [path.relative(primary, shared)]);
    assert.equal((await resolveWorkspace({ workspaceRoot: primary })).id, "@example/primary");
    assert.equal((await resolveWorkspace({ workspaceRoot: primary, selector: "@example/shared", workspaces })).id, "@example/shared");
    assert.equal((await resolveWorkspace({ workspaceRoot: primary, selector: path.relative(primary, shared), workspaces })).id, "@example/shared");
  } finally { await rm(primary, { recursive: true, force: true }); await rm(shared, { recursive: true, force: true }); }
});

test("workspace discovery rejects duplicate workspace IDs and unknown selectors", async () => {
  const primary = await mkdtemp(path.join(os.tmpdir(), "cw-validation-duplicate-"));
  const shared = await mkdtemp(path.join(os.tmpdir(), "cw-validation-duplicate-shared-"));
  try {
    await writeWorkspace(primary, { workspaces: [path.relative(primary, shared)] }, "same");
    await writeWorkspace(shared, {}, "same");
    await assert.rejects(discoverWorkspaces({ workspaceRoot: primary }), /Duplicate workspace ID/);
    await writeWorkspace(primary, {}, "primary");
    const workspaces = await discoverWorkspaces({ workspaceRoot: primary });
    await assert.rejects(resolveWorkspace({ workspaceRoot: primary, selector: "missing", workspaces }), /No registered workspace matches/);
  } finally { await rm(primary, { recursive: true, force: true }); await rm(shared, { recursive: true, force: true }); }
});

test("registry resolves workspaces and app ownership through the shared discovery graph", async () => {
  const primary = await mkdtemp(path.join(os.tmpdir(), "cw-validation-primary-"));
  const shared = await mkdtemp(path.join(os.tmpdir(), "cw-validation-shared-"));
  try {
    await createApp(primary, "apps/local-app", "local-app");
    await createApp(shared, "packages/apps/shared-app", "shared-app");
    await writeWorkspace(primary, { workspaces: [path.relative(primary, shared)] }, "primary");
    await writeWorkspace(shared, {}, "shared-workspace");
    const workspaces = await discoverWorkspaces({ workspaceRoot: primary });
    assert.equal(workspaces.length, 2);
    const primaryWorkspace = await resolveWorkspace({ workspaceRoot: primary, workspaces });
    const sharedWorkspace = await resolveWorkspace({ workspaceRoot: primary, selector: path.basename(shared), workspaces });
    assert.equal(primaryWorkspace.root, await realpath(primary));
    assert.equal(sharedWorkspace.root, await realpath(shared));
    assert.deepEqual((await discoverApplications({ workspace: sharedWorkspace })).map(app => app.application.id), ["shared-app"]);
    assert.equal((await resolveApplication({ workspace: sharedWorkspace, selector: "shared-app" })).application.id, "shared-app");
    await assert.rejects(resolveApplication({ workspace: sharedWorkspace, selector: "local-app" }), /No Creator Workspace application matches --app local-app/);
  } finally {
    await rm(primary, { recursive: true, force: true });
    await rm(shared, { recursive: true, force: true });
  }
});
