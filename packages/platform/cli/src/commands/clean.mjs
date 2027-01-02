import path from "node:path";
import { realpath } from "node:fs/promises";
import { discoverWorkspaces } from "@creator-workspace/platform-registry";
import { cleanWorkspaceArtifacts } from "@creator-workspace/platform-workspaces";
import { cleanCommandArtifacts } from "@creator-workspace/platform-observability";

export async function runCleanCommand({ workspaceRoot = process.cwd() } = {}) {
  const root = await realpath(path.resolve(workspaceRoot));
  const workspaces = await discoverWorkspaces({ workspaceRoot: root });
  const removed = await cleanWorkspaceArtifacts(root, workspaces);
  for (const workspace of workspaces) {
    const artifacts = await cleanCommandArtifacts(workspace.root);
    removed.push(...artifacts.map(artifact =>
      path.relative(root, path.join(workspace.root, artifact)).split(path.sep).join("/")
    ));
  }
  if (removed.length) {
    for (const target of removed) process.stdout.write("Removed " + target + "\n");
  } else {
    process.stdout.write("No generated workspace artifacts found.\n");
  }
  return { removed };
}
