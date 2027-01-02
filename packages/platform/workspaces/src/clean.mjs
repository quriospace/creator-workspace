import { lstat, rm } from "node:fs/promises";
import path from "node:path";
import {
  discoverApplications, discoverPackages, discoverWorkspaces
} from "@creator-workspace/platform-registry";

const WORKSPACE_ARTIFACTS = ["node_modules", "dist"];
const PACKAGE_ARTIFACTS = ["node_modules", "dist"];
const APP_ARTIFACTS = ["node_modules", "dist", ".wrangler", ".creator-workspace"];

async function removeDirectory(target, workspaceRoot, removed) {
  let stat;
  try { stat = await lstat(target); }
  catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  if (!stat.isDirectory() && !stat.isSymbolicLink()) {
    throw new Error("Refusing to remove a generated-artifact path that is not a directory: " + target);
  }
  await rm(target, { recursive: true, force: true });
  removed.push(path.relative(workspaceRoot, target).split(path.sep).join("/"));
}

export async function cleanWorkspaceArtifacts(workspaceRoot = process.cwd()) {
  const root = path.resolve(workspaceRoot);
  const workspaces = await discoverWorkspaces({ workspaceRoot: root });
  const applications = await discoverApplications({ workspaceRoot: root });
  const targets = new Set();

  for (const workspace of workspaces) {
    for (const artifact of WORKSPACE_ARTIFACTS) targets.add(path.join(workspace.root, artifact));
    const packages = await discoverPackages({ workspaceRoot: workspace.root });
    for (const owner of packages) {
      if (owner.entityType !== "package") continue;
      for (const artifact of PACKAGE_ARTIFACTS) targets.add(path.join(owner.dir, artifact));
    }
  }
  for (const application of applications) {
    for (const artifact of APP_ARTIFACTS) targets.add(path.join(application.root, artifact));
  }

  const removed = [];
  for (const target of targets) await removeDirectory(target, root, removed);
  return removed;
}
