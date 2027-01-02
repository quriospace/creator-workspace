import { cleanApplicationArtifacts } from "@creator-workspace/platform-workspaces";
import { cleanCommandArtifacts } from "@creator-workspace/platform-observability";

export async function runCleanCommand({ workspaceRoot = process.cwd() } = {}) {
  const removed = [
    ...await cleanApplicationArtifacts(workspaceRoot),
    ...await cleanCommandArtifacts(workspaceRoot)
  ];
  if (removed.length) {
    for (const target of removed) process.stdout.write("Removed " + target + "\n");
  } else {
    process.stdout.write("No generated app or workspace artifacts found.\n");
  }
  return { removed };
}
