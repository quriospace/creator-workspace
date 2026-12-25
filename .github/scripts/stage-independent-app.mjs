import { readFile, writeFile, lstat, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

function argument(name) {
  const index = process.argv.indexOf(name);
  if (index < 0 || !process.argv[index + 1]) throw new Error("Missing required argument " + name);
  return process.argv[index + 1];
}

export function extendWorkspaceLockfile({ packageJson, lockfile, appId }) {
  if (lockfile.lockfileVersion !== 3 || !lockfile.packages || !lockfile.packages[""]) {
    throw new Error("The pinned platform package-lock.json must use lockfile version 3.");
  }
  const workspacePath = "packages/apps/" + appId;
  const packageName = packageJson.name;
  if (typeof packageName !== "string" || !/^@[^/]+\/app-[a-z][a-z0-9-]*$/.test(packageName)) {
    throw new Error("The app package name must use the @scope/app-<id> convention.");
  }
  const packageEntry = { name: packageName, version: packageJson.version };
  for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    if (packageJson[field] && Object.keys(packageJson[field]).length) {
      packageEntry[field] = packageJson[field];
    }
  }
  const dependencyNames = Object.keys({
    ...packageEntry.dependencies,
    ...packageEntry.devDependencies,
    ...packageEntry.optionalDependencies
  });
  for (const name of dependencyNames) {
    if (!lockfile.packages["node_modules/" + name]) {
      throw new Error("Dependency '" + name + "' is not present in the pinned platform lockfile. Add and lock it in Creator Workspace before invoking this app.");
    }
  }
  if (lockfile.packages[workspacePath] || lockfile.packages["node_modules/" + packageName]) {
    throw new Error("The app workspace already exists in the pinned platform lockfile: " + workspacePath);
  }
  lockfile.packages[workspacePath] = packageEntry;
  lockfile.packages["node_modules/" + packageName] = { resolved: workspacePath, link: true };
  return lockfile;
}

export async function stageIndependentApp({ workspaceRoot, sourceDirectory, platformRef }) {
  if (!/^[0-9a-f]{40}$/i.test(platformRef || "")) {
    throw new Error("platform_ref must be a full 40-character commit SHA.");
  }
  const app = JSON.parse(await readFile(path.join(sourceDirectory, "package.json"), "utf8"));
  const config = JSON.parse(await readFile(path.join(sourceDirectory, ".creator-platform.json"), "utf8"));
  const id = config.appId;
  if (config.repository !== "quriospace/creator-workspace" || config.ref !== platformRef) {
    throw new Error("App platform pin must match the reusable workflow platform_ref.");
  }
  if (!/^[a-z][a-z0-9-]{1,48}$/.test(id || "") || app.creatorWorkspace?.contractVersion !== 2 || app.creatorWorkspace?.id !== id) {
    throw new Error("App package metadata must declare contract v2 and matching app ID.");
  }
  const lockPath = path.join(workspaceRoot, "package-lock.json");
  const lockfile = JSON.parse(await readFile(lockPath, "utf8"));
  extendWorkspaceLockfile({ packageJson: app, lockfile, appId: id });
  const target = path.join(workspaceRoot, "packages", "apps", id);
  try {
    await lstat(target);
    throw new Error("App workspace already exists: " + target);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await writeFile(lockPath, JSON.stringify(lockfile, null, 2) + "\n");
  await mkdir(path.dirname(target), { recursive: true });
  await rename(sourceDirectory, target);
  return { appId: id, target };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const workspaceRoot = process.cwd();
  await stageIndependentApp({
    workspaceRoot,
    sourceDirectory: path.resolve(argument("--source")),
    platformRef: argument("--platform-ref")
  });
}
