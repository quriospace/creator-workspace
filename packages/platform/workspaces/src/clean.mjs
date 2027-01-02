import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { discoverWorkspaceRoots, inspectWorkspaceReference } from "@creator-workspace/platform-registry";

const APP_ARTIFACTS = ["dist", ".wrangler", ".creator-workspace"];

export async function cleanApplicationArtifacts(workspaceRoot = process.cwd()) {
  const workspaces = await discoverWorkspaceRoots({ workspaceRoot });
  const removed = [];
  for (const workspace of workspaces) {
    for (const relativeRoot of workspace.applicationRoots) {
      const inspected = await inspectWorkspaceReference(workspace.root, relativeRoot, { allowMissing: true });
      if (!inspected.exists) continue;
      const entries = await readdir(inspected.path, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isSymbolicLink()) {
          throw new Error("Application discovery does not follow symbolic links: " + path.join(inspected.path, entry.name));
        }
        if (!entry.isDirectory()) continue;
        const applicationRoot = path.join(inspected.path, entry.name);
        for (const artifact of APP_ARTIFACTS) {
          const target = path.join(applicationRoot, artifact);
          let stat;
          try { stat = await lstat(target); }
          catch (error) {
            if (error?.code === "ENOENT") continue;
            throw error;
          }
          if (!stat.isDirectory() && !stat.isSymbolicLink()) {
            throw new Error("Refusing to remove a generated-artifact path that is not a directory: " + target);
          }
          await rm(target, { recursive: true, force: true });
          removed.push(path.relative(workspaceRoot, target).split(path.sep).join("/"));
        }
      }
    }
  }
  return removed;
}
