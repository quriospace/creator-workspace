import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";

const APP_ARTIFACTS = ["dist", ".wrangler", ".creator-workspace"];

export async function cleanApplicationArtifacts(workspaceRoot = process.cwd()) {
  const appsRoot = path.join(workspaceRoot, "packages", "apps");
  let appEntries = [];
  try {
    const rootStat = await lstat(appsRoot);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      throw new Error("Application root must be a regular directory: " + appsRoot);
    }
    appEntries = await readdir(appsRoot, { withFileTypes: true });
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const targets = appEntries
    .filter(entry => entry.isDirectory())
    .flatMap(entry => APP_ARTIFACTS.map(name => path.join(appsRoot, entry.name, name)));
  const removed = [];
  for (const target of targets) {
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
    removed.push(path.relative(workspaceRoot, target).split(path.sep).join("/"));
  }
  return removed;
}
