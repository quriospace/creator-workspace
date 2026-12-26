import path from "node:path";
import { existsSync } from "node:fs";
import { lstat, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { discoverWorkspaceRoots, planWorkspaceMaterialization } from "@creator-workspace/platform-registry";
import { ensureSafeDirectory, isWithinPath } from "./path-safety.mjs";

function run(command, args, { cwd, env = process.env, inherit = false } = {}) {
  const result = spawnSync(command, args, {
    cwd, env, encoding: "utf8", stdio: inherit ? "inherit" : "pipe"
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || command + " failed").trim());
  }
  return result;
}

async function checkoutWorkspace(source, target, boundary, environment) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(source.repository || "")) {
    throw new Error("Remote workspace requires a valid owner/repository value.");
  }
  const followsMain = source.ref === "main";
  if (!followsMain && !/^[0-9a-f]{40}$/i.test(source.ref || "")) {
    throw new Error("Remote workspace ref must be main or a full 40-character commit SHA.");
  }
  const hooksPath = await mkdtemp(path.join(tmpdir(), "cw-git-hooks-"));
  const git = (args, cwd) => run("git", ["-c", "core.hooksPath=" + hooksPath, ...args], {
    cwd, env: environment
  });
  try {
    const cloneArgs = ["clone", "--no-checkout"];
    if (followsMain) cloneArgs.push("--depth", "1", "--branch", "main");
    cloneArgs.push("https://github.com/" + source.repository + ".git", target);
    git(cloneArgs);
    if (followsMain) {
      git(["checkout", "--detach", "FETCH_HEAD"], target);
    } else {
      git(["fetch", "--no-tags", "origin", source.ref], target);
      git(["checkout", "--detach", "FETCH_HEAD"], target);
      const checkedOutRevision = git(["rev-parse", "HEAD"], target).stdout.trim();
      if (checkedOutRevision.toLowerCase() !== source.ref.toLowerCase()) {
        throw new Error("Remote workspace checkout did not resolve the requested commit: " + source.ref);
      }
    }
    const checkedOut = await realpath(target);
    if (boundary && !isWithinPath(checkedOut, boundary)) {
      throw new Error("Remote workspace checkout escaped the configured workspace boundary.");
    }
    return checkedOut;
  } finally {
    await rm(hooksPath, { recursive: true, force: true });
  }
}

/** Materialize the complete transitive graph; only explicitly trusted roots may pre-exist as remote targets. */
export async function materializeWorkspaceGraph({
  workspaceRoot = process.cwd(),
  boundary = process.env.CW_WORKSPACES_BOUNDARY,
  platformRoot = process.env.CW_PLATFORM_ROOT,
  maxPasses = 50,
  environment = process.env
} = {}) {
  const primaryRoot = await realpath(path.resolve(workspaceRoot));
  const boundaryRoot = boundary ? await realpath(path.resolve(boundary)) : null;
  if (boundaryRoot && !isWithinPath(primaryRoot, boundaryRoot)) {
    throw new Error("Primary workspace must remain inside the workspace boundary.");
  }
  const trustedRoots = [];
  let trustedPlatformRoot = platformRoot ? await realpath(platformRoot) : null;
  if (!trustedPlatformRoot) {
    const manifest = JSON.parse(await readFile(path.join(primaryRoot, "package.json"), "utf8"));
    if (manifest.name === "creator-workspace") trustedPlatformRoot = primaryRoot;
  }
  if (trustedPlatformRoot) trustedRoots.push(trustedPlatformRoot);

  let completedPlan;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    const plan = await planWorkspaceMaterialization({
      workspaceRoot: primaryRoot,
      boundary: boundaryRoot || undefined,
      trustedWorkspaceRoots: trustedRoots
    });
    if (trustedPlatformRoot && plan.platformRoot !== trustedPlatformRoot) {
      throw new Error("The configured Creator Workspace platform root does not match the registered workspace graph.");
    }
    if (plan.platformRoot && plan.platformRoot !== primaryRoot) {
      const registration = plan.workspaces.find(item => item.path === plan.platformRoot);
      if (registration?.repository !== "quriospace/creator-workspace" || registration?.ref !== "main") {
        throw new Error("The Creator Workspace runtime dependency must use quriospace/creator-workspace at main.");
      }
    }
    const pending = plan.workspaces.filter(item => item.action === "checkout");
    if (!pending.length) {
      completedPlan = plan;
      break;
    }
    for (const workspace of pending) {
      const parent = path.dirname(workspace.path);
      const parentBoundary = boundaryRoot || path.parse(parent).root;
      await ensureSafeDirectory(parent, parentBoundary);
      try {
        await lstat(workspace.path);
        throw new Error("Remote workspace target already exists; refusing to trust pre-existing contents: " + workspace.path);
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
      const checkedOut = await checkoutWorkspace(workspace, workspace.path, boundaryRoot, environment);
      trustedRoots.push(checkedOut);
    }
  }
  if (!completedPlan) throw new Error("Workspace graph exceeded the " + maxPasses + "-pass materialization limit.");
  if (!completedPlan.platformRoot) throw new Error("Register creator-workspace in the workspace graph.");
  const workspaces = await discoverWorkspaceRoots({
    workspaceRoot: primaryRoot,
    boundary: boundaryRoot || undefined
  });
  return Object.freeze({ primaryRoot, platformRoot: completedPlan.platformRoot, workspaces });
}

function installWorkspaceDependencies(directory) {
  const hasLockfile = existsSync(path.join(directory, "package-lock.json"));
  const args = hasLockfile
    ? ["ci", "--ignore-scripts", "--no-audit", "--no-fund"]
    : ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false"];
  run("npm", args, { cwd: directory, inherit: true });
}

/** Materialize, verify and independently install the registered workspace graph. */
export async function prepareWorkspaces(options = {}) {
  const graph = await materializeWorkspaceGraph(options);
  const installed = [];
  for (const workspace of graph.workspaces) {
    if (workspace.root === graph.platformRoot) continue;
    installWorkspaceDependencies(workspace.root);
    installed.push(workspace.root);
  }
  process.stdout.write("Prepared dependencies for " + installed.length + " registered workspace(s).\n");
  return Object.freeze({ ...graph, installed: Object.freeze(installed) });
}
