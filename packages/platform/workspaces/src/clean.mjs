import { lstat, rm } from "node:fs/promises";
import path from "node:path";
import { discoverApplications } from "@creator-workspace/platform-registry";

const APP_ARTIFACTS = ["dist", ".wrangler", ".creator-workspace"];

export async function cleanApplicationArtifacts(workspaceRoot = process.cwd()) {
  const applications = await discoverApplications({ workspaceRoot });
  const removed = [];
  for (const application of applications) {
    for (const artifact of APP_ARTIFACTS) {
      const target = path.join(application.root, artifact);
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
  return removed;
}
