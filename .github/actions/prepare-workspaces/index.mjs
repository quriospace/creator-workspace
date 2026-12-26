import { appendFile, lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { ensureSafeDirectory, isWithinPath } from "./path-safety.mjs";
import { spawnSync } from "node:child_process";

const root = await realpath(process.env.GITHUB_WORKSPACE);
const workspacesRoot = path.join(root, "workspaces");
await ensureSafeDirectory(workspacesRoot, root);
const workspacesBoundary = await realpath(workspacesRoot);
const requestedPrimary = path.resolve(root, process.env.PRIMARY);
await ensureSafeDirectory(requestedPrimary, workspacesBoundary);
const primary = await realpath(requestedPrimary);
if (!isWithinPath(primary, workspacesBoundary)) {
  throw new Error("Caller workspace must be under root/workspaces.");
}

async function readPackageName(directory) {
  const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
  return manifest.name;
}

function run(command, args, { cwd, env = process.env, inherit = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    stdio: inherit ? "inherit" : "pipe"
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || command + " failed").trim());
  }
  return result;
}

// Bootstrap is the only Git checkout left in this adapter: the platform must exist
// before it can own the rest of the registered workspace lifecycle.
let platform = primary;
if (await readPackageName(primary) !== "creator-workspace") {
  platform = path.join(workspacesBoundary, "creator-workspace");
  await ensureSafeDirectory(path.dirname(platform), workspacesBoundary);
  try {
    await lstat(platform);
    throw new Error("Creator Workspace bootstrap target already exists; refusing to trust pre-existing contents: " + platform);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  run("git", [
    "clone", "--depth", "1", "--branch", "main",
    "https://github.com/quriospace/creator-workspace.git", platform
  ]);
  platform = await realpath(platform);
}

const bootstrapArgs = [
  ...(await (async () => {
    try { await lstat(path.join(platform, "package-lock.json")); return ["ci"]; }
    catch (error) { if (error?.code === "ENOENT") return ["install", "--package-lock=false"]; throw error; }
  })()),
  "--ignore-scripts", "--no-audit", "--no-fund"
];
run("npm", bootstrapArgs, { cwd: platform, inherit: true });

const cli = path.join(platform, "packages/platform/cli/bin/cw.mjs");
run(process.execPath, [cli, "workspaces", "prepare"], {
  cwd: primary,
  inherit: true,
  env: {
    ...process.env,
    CW_PLATFORM_ROOT: platform,
    CW_WORKSPACES_BOUNDARY: workspacesBoundary
  }
});

await appendFile(
  process.env.GITHUB_OUTPUT,
  "primary=" + primary + "\nplatform=" + path.relative(root, platform) + "\n"
);
