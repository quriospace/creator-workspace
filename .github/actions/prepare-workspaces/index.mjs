import { existsSync } from "node:fs";
import { appendFile, lstat, readFile, realpath } from "node:fs/promises";
import { ensureSafeDirectory, isWithinPath } from "./path-safety.mjs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = await realpath(process.env.GITHUB_WORKSPACE);
const workspacesRoot = path.join(root, "workspaces");
await ensureSafeDirectory(workspacesRoot, root);
const workspacesBoundary = await realpath(workspacesRoot);
const isInsideWorkspaces = directory => isWithinPath(directory, workspacesBoundary);
const primary = await realpath(path.resolve(root, process.env.PRIMARY));

async function pathExists(directory) {
  try { await lstat(directory); return true; }
  catch (error) { if (error?.code === "ENOENT") return false; throw error; }
}

async function readManifest(directory) {
  return JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: options.inherit ? "inherit" : "pipe",
    ...options
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || command + " failed in " + (options.cwd || process.cwd()));
  }
  return result;
}

async function checkoutWorkspace(source, target) {
  if (!source.repository || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(source.repository)) {
    throw new Error("Remote workspace requires a valid owner/repository value.");
  }
  const followsMain = source.ref === "main";
  if (!followsMain && !/^[0-9a-f]{40}$/i.test(source.ref || "")) {
    throw new Error("Remote workspace ref must be main or a full 40-character commit SHA.");
  }

  // Public source repositories can be cloned anonymously. Do not pass GITHUB_TOKEN
  // or any other workflow credential into Git or workspace-controlled processes.
  const cloneArgs = ["clone", "--no-checkout"];
  if (followsMain) cloneArgs.push("--depth", "1", "--branch", "main");
  cloneArgs.push("https://github.com/" + source.repository + ".git", target);
  run("git", cloneArgs);
  if (followsMain) {
    run("git", ["checkout", "--detach", "FETCH_HEAD"], { cwd: target });
    return;
  }

  // A pinned commit may exist only on a non-default branch. Fetch that exact
  // object explicitly instead of assuming the default-branch clone contains it.
  run("git", ["fetch", "--no-tags", "origin", source.ref], { cwd: target });
  run("git", ["checkout", "--detach", "FETCH_HEAD"], { cwd: target });
  const checkedOutRevision = run("git", ["rev-parse", "HEAD"], { cwd: target }).stdout.trim();
  if (checkedOutRevision.toLowerCase() !== source.ref.toLowerCase()) {
    throw new Error("Remote workspace checkout did not resolve the requested commit: " + source.ref);
  }
}

if (!isInsideWorkspaces(primary)) throw new Error("Caller workspace must be under root/workspaces.");

const queue = [primary];
const visited = new Set();
const trustedRemoteCheckouts = new Map();
const workspaceRoots = [];

while (queue.length) {
  const directory = await realpath(queue.shift());
  if (!isInsideWorkspaces(directory)) throw new Error("Workspace escaped root/workspaces.");
  if (visited.has(directory)) continue;

  visited.add(directory);
  workspaceRoots.push(directory);
  const manifest = await readManifest(directory);

  for (const entry of manifest.creatorWorkspace?.workspaces || []) {
    const source = typeof entry === "string" ? { path: entry } : entry;
    if (!source.path) throw new Error("Workspace registration requires a relative path.");

    const target = path.resolve(directory, source.path);
    if (!isInsideWorkspaces(target)) throw new Error("Workspace path must stay under root/workspaces.");

    if (source.repository) {
      const descriptor = JSON.stringify({ repository: source.repository, ref: source.ref });
      const previousCheckout = trustedRemoteCheckouts.get(target);
      if (previousCheckout) {
        if (previousCheckout !== descriptor) {
          throw new Error("Remote workspace path is registered with conflicting repository revisions: " + target);
        }
      } else {
        if (target === workspacesRoot) throw new Error("Remote workspace target cannot be the workspaces root.");
        await ensureSafeDirectory(path.dirname(target), workspacesBoundary);
        if (await pathExists(target)) {
          throw new Error("Remote workspace target already exists; refusing to trust pre-existing contents: " + target);
        }
        await checkoutWorkspace(source, target);
        const checkedOut = await realpath(target);
        if (!isInsideWorkspaces(checkedOut)) throw new Error("Remote workspace checkout escaped root/workspaces.");
        trustedRemoteCheckouts.set(target, descriptor);
      }
    } else if (!existsSync(target)) {
      throw new Error("Local workspace must already exist: " + target);
    }
    queue.push(target);
  }
}

let platform = "";
for (const directory of workspaceRoots) {
  const manifest = await readManifest(directory);
  if (manifest.name === "creator-workspace") platform = directory;
}
if (!platform) throw new Error("Register creator-workspace in the workspace graph.");

// Bootstrap the platform CLI; it owns graph validation and dependency installation.
const platformLockfile = existsSync(path.join(platform, "package-lock.json"));
const bootstrapArgs = platformLockfile
  ? ["ci", "--ignore-scripts", "--no-audit", "--no-fund"]
  : ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false"];
run("npm", bootstrapArgs, { cwd: platform, inherit: true });
run(process.execPath, [
  path.join(platform, "packages/platform/cli/bin/cw.mjs"),
  "workspaces",
  "prepare"
], { cwd: primary, inherit: true, env: { ...process.env, CW_PLATFORM_ROOT: platform } });

await appendFile(
  process.env.GITHUB_OUTPUT,
  "primary=" + primary + "\nplatform=" + path.relative(root, platform) + "\n"
);
