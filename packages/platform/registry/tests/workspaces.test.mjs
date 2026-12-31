import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, rm, writeFile, symlink, realpath } from "node:fs/promises";
import { discoverWorkspaceRoots, discoverWorkspaces, resolveWorkspace } from "../src/workspaces.mjs";

async function writeWorkspace(root, references = []) {
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "@example/" + path.basename(root), version: "1.0.0",
    creatorWorkspace: { contractVersion: 1, workspaces: references }
  }));
}

test("workspace graph discovery is deterministic and deduplicates cycles", async () => {
  const primary = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-primary-"));
  const shared = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-shared-"));
  try {
    await writeWorkspace(primary, [path.relative(primary, shared)]);
    await writeWorkspace(shared, [path.relative(shared, primary)]);
    const first = await discoverWorkspaceRoots({ workspaceRoot: primary });
    const second = await discoverWorkspaceRoots({ workspaceRoot: primary });
    assert.deepEqual(first.map(item => item.root), [await realpath(primary), await realpath(shared)]);
    assert.deepEqual(second.map(item => item.root), first.map(item => item.root));
  } finally {
    await rm(primary, { recursive: true, force: true });
    await rm(shared, { recursive: true, force: true });
  }
});

test("workspace graph rejects missing registered directories and intermediate symlinks", async () => {
  const primary = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-safety-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-outside-"));
  try {
    await writeWorkspace(primary, ["missing"]);
    await assert.rejects(discoverWorkspaceRoots({ workspaceRoot: primary }), /Additional workspace must be an existing real directory/);
    await writeWorkspace(primary, ["linked/child"]);
    await mkdir(path.join(outside, "child"), { recursive: true });
    await symlink(outside, path.join(primary, "linked"));
    await assert.rejects(discoverWorkspaceRoots({ workspaceRoot: primary }), /symbolic-link component/);
  } finally {
    await rm(primary, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("workspace resolution returns exactly one registered workspace", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-resolve-"));
  try {
    await writeWorkspace(root);
    const workspaces = await discoverWorkspaces({ workspaceRoot: root });
    const resolved = await resolveWorkspace({ workspaceRoot: root, selector: workspaces[0].id, workspaces });
    assert.equal(resolved.root, await realpath(root));
    await assert.rejects(resolveWorkspace({ workspaceRoot: root, selector: "missing", workspaces }), /No registered workspace matches/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
