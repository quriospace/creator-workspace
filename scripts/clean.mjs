import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP_ARTIFACTS = ["dist", ".wrangler", ".creator-workspace"];

export async function cleanWorkspaceArtifacts(workspaceRoot = ROOT) {
  const appsRoot = path.join(workspaceRoot, "packages", "apps");
  const appEntries = await readdir(appsRoot, { withFileTypes: true });
  const targets = [
    ...appEntries
      .filter(entry => entry.isDirectory())
      .flatMap(entry => APP_ARTIFACTS.map(name => path.join(appsRoot, entry.name, name))),
    path.join(workspaceRoot, ".output")
  ];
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const removed = await cleanWorkspaceArtifacts();
  if (removed.length) {
    for (const target of removed) process.stdout.write("Removed " + target + "\n");
  } else {
    process.stdout.write("No generated app or workspace artifacts found.\n");
  }
}
