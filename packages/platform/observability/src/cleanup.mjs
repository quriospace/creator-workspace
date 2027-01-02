import { lstat, rm } from "node:fs/promises";
import path from "node:path";

export async function cleanCommandArtifacts(workspaceRoot = process.cwd()) {
  const target = path.join(workspaceRoot, ".output");
  let stat;
  try {
    stat = await lstat(target);
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
  if (!stat.isDirectory() && !stat.isSymbolicLink()) {
    throw new Error("Refusing to remove a generated-artifact path that is not a directory: " + target);
  }
  await rm(target, { recursive: true, force: true });
  return [".output"];
}
