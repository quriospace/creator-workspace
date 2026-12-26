import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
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
  const installed = [];
  for (const workspace of workspaces) {
    const manifest = JSON.parse(await readFile(path.join(workspace.root, "package.json"), "utf8"));
    if (manifest.name === "creator-workspace") continue;
    installWorkspaceDependencies(workspace.root);
    installed.push(workspace.root);
  }
  process.stdout.write("Prepared dependencies for " + installed.length + " registered workspace(s).\n");
  return installed;
}
