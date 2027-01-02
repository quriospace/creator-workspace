import { lstat, rm } from "node:fs/promises";
import path from "node:path";

export async function cleanCommandArtifacts(workspaceRoot = process.cwd()) {
  const targets = [".output", ".cw-command-runs"];
  const removed = [];
  for (const relativePath of targets) {
    const target = path.join(workspaceRoot, relativePath);
    let stat;
    try {
      stat = await lstat(target);
    } catch (error) {
      if (error?.code === "ENOENT") continue;
      throw error;
    }
    if (!stat.isDirectory() && !stat.isSymbolicLink()) {
      throw new Error("Refusing to remove a generated-artifact path that is not a directory: " + target);
    }
    await rm(target, { recursive: true, force: true });
    removed.push(relativePath);
  }
  return removed;
}
