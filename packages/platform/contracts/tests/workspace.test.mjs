import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  getWorkspaceReferencePath,
  readWorkspaceManifest,
  validateWorkspaceManifest,
  WORKSPACE_CONTRACT_VERSION
} from "../src/index.mjs";

test("workspace manifest supports local paths, branch-following and pinned external workspace sources", () => {
  const workspace = validateWorkspaceManifest({
    name: "example-workspace",
    creatorWorkspace: {
      contractVersion: WORKSPACE_CONTRACT_VERSION,
      workspaces: [
        "../shared-workspace",
        {
          path: "../creator-workspace",
          repository: "quriospace/creator-workspace",
          ref: "main"
        },
        {
          path: "../pinned-workspace",
          repository: "quriospace/pinned-workspace",
          ref: "a".repeat(40)
        }
      ],
      applications: { roots: ["apps", "products"] }
    }
  });
  assert.equal(getWorkspaceReferencePath(workspace.workspaces[0]), "../shared-workspace");
  assert.deepEqual(workspace.workspaces[1], {
    path: "../creator-workspace",
    repository: "quriospace/creator-workspace",
    ref: "main"
  });
  assert.deepEqual(workspace.workspaces[2], {
    path: "../pinned-workspace",
    repository: "quriospace/pinned-workspace",
    ref: "a".repeat(40)
  });
  assert.deepEqual(workspace.applications.roots, ["apps", "products"]);
});

test("workspace manifest defaults application roots and additional workspaces", () => {
  const workspace = validateWorkspaceManifest({
    creatorWorkspace: { contractVersion: WORKSPACE_CONTRACT_VERSION }
  });
  assert.deepEqual(workspace.workspaces, []);
  assert.deepEqual(workspace.applications.roots, ["packages/apps", "apps"]);
});

test("workspace manifest rejects unsupported versions, unsafe paths and invalid source pins", () => {
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 99 } }), /workspace contract v1/);
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 1, applications: { roots: ["../outside"] } } }), /relative path/);
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 1, workspaces: ["../shared", "../shared"] } }), /duplicate paths/);
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 1, workspaces: ["/absolute"] } }), /relative path/);
  assert.throws(() => validateWorkspaceManifest({ creatorWorkspace: { contractVersion: 1, workspaces: [{ path: "../platform", repository: "quriospace/creator-workspace", ref: "next" }] } }), /main branch or a full 40-character/);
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
    assert.equal(getWorkspaceReferencePath(workspace.workspaces[0]), "../shared");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
