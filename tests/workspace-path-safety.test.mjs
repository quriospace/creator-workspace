import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { lstat, mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { ensureSafeDirectory } from "../.github/actions/prepare-workspaces/path-safety.mjs";

test("creates missing path segments individually beneath the canonical workspace boundary", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-safe-workspace-"));
  try {
    const boundary = path.join(root, "workspaces");
    await mkdir(boundary);
    const result = await ensureSafeDirectory(path.join(boundary, "nested", "workspace", "parent"), boundary);
    assert.equal(result, await realpath(result));
    assert.ok(result.startsWith(await realpath(boundary) + path.sep));
    assert.ok((await lstat(path.join(boundary, "nested"))).isDirectory());
    assert.ok((await lstat(path.join(boundary, "nested", "workspace"))).isDirectory());
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("accepts a requested path expressed through a symlinked boundary and creates beneath its canonical target", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-safe-workspace-boundary-"));
  try {
    const canonicalBoundary = path.join(root, "canonical-workspaces");
    const boundaryAlias = path.join(root, "workspaces");
    await mkdir(canonicalBoundary);
    await symlink(canonicalBoundary, boundaryAlias);

    const result = await ensureSafeDirectory(path.join(boundaryAlias, "nested", "workspace"), boundaryAlias);
    const canonical = await realpath(canonicalBoundary);
    assert.equal(result, path.join(canonical, "nested", "workspace"));
    assert.equal(await realpath(result), result);
    assert.ok((await lstat(path.join(canonicalBoundary, "nested"))).isDirectory());
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rejects an existing symlink ancestor before creating descendants", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-safe-workspace-link-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-safe-workspace-outside-"));
  try {
    const boundary = path.join(root, "workspaces");
    await mkdir(boundary);
    await symlink(outside, path.join(boundary, "redirect"));
    await assert.rejects(
      ensureSafeDirectory(path.join(boundary, "redirect", "new", "workspace"), boundary),
      /symbolic-link ancestor/
    );
    await assert.rejects(lstat(path.join(outside, "new")), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
