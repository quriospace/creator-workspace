import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readWorkspaceManifest, validateWorkspaceManifest, WORKSPACE_CONTRACT_VERSION } from "../src/index.mjs";

test("workspace manifest uses a versioned creatorWorkspace package metadata contract", () => {
  const workspace = validateWorkspaceManifest({
    name: "example-workspace",
    creatorWorkspace: {
      contractVersion: WORKSPACE_CONTRACT_VERSION,
      workspaces: ["../shared-workspace"],
      applications: { roots: ["apps", "products"] }
    }
  });
  assert.deepEqual(workspace.workspaces, ["../shared-workspace"]);
  assert.deepEqual(workspace.applications.roots, ["apps", "products"]);
});

test("workspace manifest defaults application roots and additional workspaces", () => {
  const workspace = validateWorkspaceManifest({
    creatorWorkspace: { contractVersion: WORKSPACE_CONTRACT_VERSION }
  });
  assert.deepEqual(workspace.workspaces, []);
  assert.deepEqual(workspace.applications.roots, ["packages/apps", "apps"]);
});

test("workspace manifest rejects unsupported versions and unsafe application roots", () => {
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 99 } }), /workspace contract v1/);
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 1, applications: { roots: ["../outside"] } } }), /relative paths/);
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 1, workspaces: ["../shared", "../shared"] } }), /duplicate paths/);
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 1, workspaces: ["/absolute"] } }), /relative paths/);
});

test("workspace reader loads creatorWorkspace from the root package.json", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-contract-"));
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "example-workspace",
      version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: ["../shared"] }
    }));
    const workspace = await readWorkspaceManifest(root);
    assert.deepEqual(workspace.workspaces, ["../shared"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
