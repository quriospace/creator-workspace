import { existsSync } from "node:fs";
import path from "node:path";
import { readFile, realpath } from "node:fs/promises";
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
  const workspaces = await discoverWorkspaceRoots({ workspaceRoot });
  let platformRoot = process.env.CW_PLATFORM_ROOT ? await realpath(process.env.CW_PLATFORM_ROOT) : null;
  if (!platformRoot) {
    const platformRoots = [];
    for (const workspace of workspaces) {
      const manifest = JSON.parse(await readFile(path.join(workspace.root, "package.json"), "utf8"));
      if (manifest.name === "creator-workspace") platformRoots.push(workspace.root);
    }
    if (platformRoots.length !== 1) {
      throw new Error("Workspace preparation requires exactly one registered creator-workspace platform root.");
    }
    [platformRoot] = platformRoots;
  }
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
