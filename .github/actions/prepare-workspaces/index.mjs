import { existsSync } from "node:fs";
import { appendFile, lstat, readFile, realpath } from "node:fs/promises";
import { ensureSafeDirectory, isWithinPath } from "./path-safety.mjs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = await realpath(process.env.GITHUB_WORKSPACE);
const workspacesRoot = path.join(root, "workspaces");
await ensureSafeDirectory(workspacesRoot, root);
const workspacesBoundary = await realpath(workspacesRoot);
const primary = await realpath(path.resolve(root, process.env.PRIMARY));
if (!isWithinPath(primary, workspacesBoundary)) throw new Error("Caller workspace must be under root/workspaces.");

async function readPackageName(directory) {
  const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
  return manifest.name;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: options.inherit ? "inherit" : "pipe",
    ...options
  });
  if (result.error) throw result.error;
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
  const cloneArgs = ["clone", "--no-checkout"];
  if (followsMain) cloneArgs.push("--depth", "1", "--branch", "main");
  cloneArgs.push("https://github.com/" + source.repository + ".git", target);
  run("git", cloneArgs);
  if (followsMain) {
    run("git", ["checkout", "--detach", "FETCH_HEAD"], { cwd: target });
    return;
  }
  run("git", ["fetch", "--no-tags", "origin", source.ref], { cwd: target });
  run("git", ["checkout", "--detach", "FETCH_HEAD"], { cwd: target });
  const checkedOutRevision = run("git", ["rev-parse", "HEAD"], { cwd: target }).stdout.trim();
  if (checkedOutRevision.toLowerCase() !== source.ref.toLowerCase()) {
    throw new Error("Remote workspace checkout did not resolve the requested commit: " + source.ref);
  }
}

// The platform CLI must be bootstrapped before it can interpret the workspace graph.
// Creator Workspace has a stable checkout location under the shared workspaces root.
const platform = await (async () => {
  if (await readPackageName(primary) === "creator-workspace") return primary;
  const target = path.join(workspacesBoundary, "creator-workspace");
  await ensureSafeDirectory(path.dirname(target), workspacesBoundary);
  try { await lstat(target); throw new Error("Creator Workspace bootstrap target already exists; refusing to trust pre-existing contents: " + target); }
  catch (error) { if (error?.code !== "ENOENT") throw error; }
  await checkoutWorkspace({ repository: "quriospace/creator-workspace", ref: "main" }, target);
  return await realpath(target);
})();

const platformLockfile = existsSync(path.join(platform, "package-lock.json"));
const bootstrapArgs = platformLockfile
  ? ["ci", "--ignore-scripts", "--no-audit", "--no-fund"]
  : ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false"];
run("npm", bootstrapArgs, { cwd: platform, inherit: true });

const cli = path.join(platform, "packages/platform/cli/bin/cw.mjs");
const trustedRoots = [platform];
let plan;
let planComplete = false;
for (let pass = 0; pass < 50; pass += 1) {
  const result = run(process.execPath, [cli, "workspaces", "plan", "--boundary", workspacesBoundary, "--trusted-root", platform, "--json"], {
    cwd: primary,
    env: { ...process.env, CW_TRUSTED_WORKSPACE_ROOTS: JSON.stringify(trustedRoots) }
  });
  try { plan = JSON.parse(result.stdout); }
  catch { throw new Error("Platform workspace planner returned invalid JSON."); }
  if (plan.platformRoot !== platform) {
    throw new Error("Creator Workspace must be registered at the shared workspaces/creator-workspace path.");
  }
  if (platform !== primary) {
    const registration = plan.workspaces.find(workspace => workspace.path === platform);
    if (registration?.repository !== "quriospace/creator-workspace" || registration?.ref !== "main") {
      throw new Error("The Creator Workspace runtime dependency must use quriospace/creator-workspace at main.");
    }
  }
  const pending = plan.workspaces.filter(workspace => workspace.action === "checkout");
  if (!pending.length) { planComplete = true; break; }
  for (const workspace of pending) {
    await ensureSafeDirectory(path.dirname(workspace.path), workspacesBoundary);
    await checkoutWorkspace(workspace, workspace.path);
    const checkedOut = await realpath(workspace.path);
    if (!isWithinPath(checkedOut, workspacesBoundary)) {
      throw new Error("Remote workspace checkout escaped root/workspaces.");
    }
    trustedRoots.push(checkedOut);
  }
}
if (!planComplete) throw new Error("Workspace graph exceeded the 50-pass materialization limit.");

run(process.execPath, [cli, "workspaces", "prepare"], {
  cwd: primary,
  inherit: true,
  env: { ...process.env, CW_PLATFORM_ROOT: platform }
});

await appendFile(
  process.env.GITHUB_OUTPUT,
  "primary=" + primary + "\nplatform=" + path.relative(root, platform) + "\n"
);
