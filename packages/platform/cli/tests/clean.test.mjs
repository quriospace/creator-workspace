import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { runCleanCommand } from "../src/commands/clean.mjs";

test("clean reports paths relative to the canonical workspace root", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "cw-cli-clean-root-"));
  const alias = root + "-alias";
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "primary-workspace",
      version: "1.0.0",
      creatorWorkspace: {
        contractVersion: 1,
        workspaces: [],
        applications: { roots: [] }
      }
    }));
    await mkdir(path.join(root, ".output", "runs", "run-1"), { recursive: true });
    await writeFile(path.join(root, ".output", "runs", "run-1", "manifest.json"), "{}");
    await symlink(root, alias, "dir");

    const result = await runCleanCommand({ workspaceRoot: alias });

    assert.deepEqual(result.removed, [".output"]);
    await assert.rejects(readFile(path.join(root, ".output", "runs", "run-1", "manifest.json")), {
      code: "ENOENT"
    });
  } finally {
    await rm(alias, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
