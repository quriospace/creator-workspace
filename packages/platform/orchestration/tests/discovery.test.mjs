import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, rm, writeFile, symlink } from "node:fs/promises";
import { discoverApplications, resolveApplication, runWorkspaceOperation } from "../src/index.mjs";

const contract = id => ({
  name: "@example/" + id, version: "1.0.0",
  dependencies: { "@example/deployment": "1.0.0" },
  creatorWorkspace: {
    contractVersion: 2, id, artifact: { directory: "dist", entry: "index.html" },
    build: { command: "npm", args: ["run", "build"] },
    tests: { local: [], live: { preview: "./tests/live.mjs", production: "./tests/live.mjs" } },
    deployment: { provider: "@example/deployment", profiles: {
      preview: { configFile: "./wrangler.preview.jsonc" },
      production: { configFile: "./wrangler.jsonc" }
    } }
  }
});
async function app(root, relative, id) {
  const directory = path.join(root, relative);
  await mkdir(path.join(directory, "tests"), { recursive: true });
  await mkdir(path.join(directory, "dist"), { recursive: true });
  await writeFile(path.join(directory, "package.json"), JSON.stringify(contract(id)));
  await writeFile(path.join(directory, "tests/live.mjs"), "export function runLiveTests() { return { verified: true }; }");
  await writeFile(path.join(directory, "wrangler.preview.jsonc"), "{}");
  await writeFile(path.join(directory, "wrangler.jsonc"), "{}");
  return directory;
}
test("discovers direct applications from default roots and sorts by ID", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-discovery-"));
  try {
    await app(root, "packages/apps/zeta", "zeta");
    await app(root, "packages/apps/alpha", "alpha");
    await mkdir(path.join(root, "packages/apps/not-an-app"), { recursive: true });
    const found = await discoverApplications({ workspaceRoot: root });
    assert.deepEqual(found.map(item => item.application.id), ["alpha", "zeta"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("discovers a root-level independent application", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-root-app-"));
  try {
    await app(path.dirname(root), path.basename(root), "standalone");
    const found = await discoverApplications({ workspaceRoot: root });
    assert.deepEqual(found.map(item => item.application.id), ["standalone"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("supports consumer-defined application roots", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-config-"));
  try {
    await app(root, "services/catalog", "catalog");
    await writeFile(path.join(root, "creator-workspace.config.json"), JSON.stringify({ applications: { roots: ["services"] } }));
    const found = await discoverApplications({ workspaceRoot: root });
    assert.deepEqual(found.map(item => item.application.id), ["catalog"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("rejects duplicate application IDs and unsafe roots", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-invalid-"));
  try {
    await app(root, "apps/one", "duplicate");
    await app(root, "apps/two", "duplicate");
    await assert.rejects(discoverApplications({ workspaceRoot: root }), /Duplicate application ID/);
    await assert.rejects(discoverApplications({ workspaceRoot: root, applicationRoots: ["../outside"] }), /safe relative/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("rejects symbolic links in configured application roots", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-link-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-outside-"));
  try {
    await app(outside, "linked", "linked");
    await mkdir(path.join(root, "apps"));
    await symlink(path.join(outside, "linked"), path.join(root, "apps", "linked"));
    await assert.rejects(discoverApplications({ workspaceRoot: root }), /symbolic links/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
test("resolves applications by ID or repository-relative path", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-select-"));
  try {
    const directory = await app(root, "apps/catalog", "catalog");
    assert.equal((await resolveApplication({ workspaceRoot: root, selector: "catalog" })).root, directory);
    assert.equal((await resolveApplication({ workspaceRoot: root, selector: "apps/catalog" })).root, directory);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("never permits workspace-wide deployment or migration", async () => {
  await assert.rejects(runWorkspaceOperation({ operation: "deploy", all: true }), /only for build and test/);
  await assert.rejects(runWorkspaceOperation({ operation: "migrate:apply", all: true }), /only for build and test/);
});

test("resolves a selected package path without validating unrelated applications", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-direct-select-"));
  try {
    const target = await app(root, "packages/apps/target", "target");
    const broken = path.join(root, "packages/apps/unrelated");
    await mkdir(broken, { recursive: true });
    await writeFile(path.join(broken, "package.json"), "{invalid");
    assert.equal((await resolveApplication({ workspaceRoot: root, selector: "packages/apps/target" })).root, target);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("rejects application paths outside the current repository", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-outside-select-"));
  try {
    await assert.rejects(resolveApplication({ workspaceRoot: root, selector: "../elsewhere" }), /inside the current workspace/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
