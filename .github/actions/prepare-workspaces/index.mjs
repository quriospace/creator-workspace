import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.env.GITHUB_WORKSPACE;
const workspacesRoot = path.join(root, "workspaces");
const primary = path.resolve(root, process.env.PRIMARY);
const isInsideWorkspaces = directory =>
  directory === workspacesRoot || directory.startsWith(workspacesRoot + path.sep);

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
  run("git", ["checkout", "--detach", followsMain ? "FETCH_HEAD" : source.ref], { cwd: target });
}

await mkdir(workspacesRoot, { recursive: true });
if (!isInsideWorkspaces(primary)) throw new Error("Caller workspace must be under root/workspaces.");

const queue = [primary];
const visited = new Set();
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

    if (!existsSync(target)) {
      await mkdir(path.dirname(target), { recursive: true });
      await checkoutWorkspace(source, target);
    }
    queue.push(target);
  }
}

for (const directory of workspaceRoots) {
  const hasLockfile = existsSync(path.join(directory, "package-lock.json"));
  const args = hasLockfile
    ? ["ci", "--ignore-scripts", "--no-audit", "--no-fund"]
    : ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false"];
  run("npm", args, { cwd: directory, inherit: true });
}

let platform = "";
for (const directory of workspaceRoots) {
  const manifest = await readManifest(directory);
  if (manifest.name === "creator-workspace") platform = directory;
}
if (!platform) throw new Error("Register creator-workspace in the workspace graph.");

await appendFile(
  process.env.GITHUB_OUTPUT,
  "primary=" + primary + "\nplatform=" + path.relative(root, platform) + "\n"
);
