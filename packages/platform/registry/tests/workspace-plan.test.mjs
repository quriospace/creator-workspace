import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { planWorkspaceMaterialization } from "../src/workspace-plan.mjs";

async function workspace(root, name, workspaces = []) {
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name,
    version: "1.0.0",
    creatorWorkspace: { contractVersion: 1, workspaces }
  }));
}

test("plans transitive local and remote workspace materialization from manifests", async () => {
  const boundary = await mkdtemp(path.join(os.tmpdir(), "cw-plan-"));
  const primary = path.join(boundary, "primary");
  const platform = path.join(boundary, "creator-workspace");
  try {
    await workspace(primary, "example-primary", [
      { path: "../creator-workspace", repository: "quriospace/creator-workspace", ref: "main" },
      "../shared"
    ]);
    await workspace(platform, "creator-workspace");
    await workspace(path.join(boundary, "shared"), "example-shared");
    const plan = await planWorkspaceMaterialization({ workspaceRoot: primary, boundary, trustedWorkspaceRoots: [platform] });
    assert.equal(plan.primaryRoot, await realpath(primary));
    assert.equal(plan.platformRoot, await realpath(platform));
    assert.deepEqual(plan.workspaces.map(item => [path.basename(item.path), item.action]), [
      ["creator-workspace", "existing"],
      ["shared", "existing"]
    ]);
  } finally { await rm(boundary, { recursive: true, force: true }); }
});

test("marks missing remote workspaces for checkout and rejects conflicting target sources", async () => {
  const boundary = await mkdtemp(path.join(os.tmpdir(), "cw-plan-remote-"));
  const primary = path.join(boundary, "primary");
  try {
    await workspace(primary, "example-primary", [
      { path: "../remote", repository: "quriospace/remote", ref: "main" }
    ]);
    const plan = await planWorkspaceMaterialization({ workspaceRoot: primary, boundary });
    assert.equal(plan.workspaces[0].action, "checkout");
    assert.equal(plan.workspaces[0].repository, "quriospace/remote");
    const first = path.join(boundary, "first");
    const second = path.join(boundary, "second");
    await workspace(primary, "example-primary", ["../first", "../second"]);
    await workspace(first, "example-first", [
      { path: "../remote", repository: "quriospace/remote", ref: "main" }
    ]);
    await workspace(second, "example-second", [
      { path: "../remote", repository: "quriospace/other", ref: "main" }
    ]);
    await assert.rejects(planWorkspaceMaterialization({ workspaceRoot: primary, boundary }), /conflicting repository revisions/);
  } finally { await rm(boundary, { recursive: true, force: true }); }
});

test("rejects an intermediate symlink in a registered workspace path", async () => {
  const boundary = await mkdtemp(path.join(os.tmpdir(), "cw-plan-link-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-plan-outside-"));
  const primary = path.join(boundary, "primary");
  try {
    await workspace(primary, "example-primary", ["../linked/child"]);
    await workspace(path.join(outside, "child"), "example-child");
    await symlink(outside, path.join(boundary, "linked"));
    await assert.rejects(
      planWorkspaceMaterialization({ workspaceRoot: primary, boundary }),
      /symbolic-link component/
    );
  } finally {
    await rm(boundary, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
