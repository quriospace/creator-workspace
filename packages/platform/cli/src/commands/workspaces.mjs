import { existsSync } from "node:fs";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { discoverWorkspaceRoots } from "@creator-workspace/platform-registry";

function installWorkspaceDependencies(directory) {
  const hasLockfile = existsSync(path.join(directory, "package-lock.json"));
  const args = hasLockfile
    ? ["ci", "--ignore-scripts", "--no-audit", "--no-fund"]
    : ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false"];
  const result = spawnSync("npm", args, { cwd: directory, encoding: "utf8", stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Dependency installation failed in workspace: " + directory);
}

export async function runWorkspacePreparation({ workspaceRoot = process.cwd() } = {}) {
  if (!process.env.CW_PLATFORM_ROOT) throw new Error("CW_PLATFORM_ROOT is required for workspace preparation.");
  const platformRoot = await realpath(process.env.CW_PLATFORM_ROOT);
  const workspaces = await discoverWorkspaceRoots({ workspaceRoot });
  if (!workspaces.some(workspace => workspace.root === platformRoot)) {
    throw new Error("The bootstrapped Creator Workspace platform must be part of the registered workspace graph.");
  }
  const installed = [];
  for (const workspace of workspaces) {
    if (workspace.root === platformRoot) continue;
    installWorkspaceDependencies(workspace.root);
    installed.push(workspace.root);
  }
  process.stdout.write("Prepared dependencies for " + installed.length + " registered workspace(s).\n");
  return installed;
}
