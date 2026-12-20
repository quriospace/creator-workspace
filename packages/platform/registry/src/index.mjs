import path from "node:path";
import { lstat, readFile, readdir } from "node:fs/promises";
import { readApplicationManifest, resolveWithin } from "@creator-workspace/platform-contracts";

const DEFAULT_ROOTS = Object.freeze(["packages/apps", "apps"]);

function validateRoots(value) {
  if (!Array.isArray(value) || !value.every(item =>
    typeof item === "string" && item.trim() &&
    !path.isAbsolute(item) && !path.win32.isAbsolute(item) &&
    !item.split(/[\\/]/).includes("..")
  )) throw new TypeError("applications.roots must be safe relative directory paths.");
  if (new Set(value).size !== value.length) throw new Error("applications.roots must not contain duplicates.");
  return value;
}

async function isRealDirectory(directory) {
  try {
    const stat = await lstat(directory);
    if (stat.isSymbolicLink()) throw new Error("Application discovery does not follow symbolic links: " + directory);
    return stat.isDirectory();
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function readCandidate(directory) {
  const manifestPath = path.join(directory, "package.json");
  let stat;
  try { stat = await lstat(manifestPath); }
  catch (error) { if (error?.code === "ENOENT") return null; throw error; }
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Application package.json must be a regular file: " + manifestPath);
  let manifest;
  try { manifest = JSON.parse(await readFile(manifestPath, "utf8")); }
  catch (error) { throw new Error("Application package.json at " + directory + " is not valid JSON: " + error.message); }
  if (manifest.creatorWorkspace === undefined) return null;
  return readApplicationManifest(directory);
}

/** Discover contract-v2 applications from the workspace root and configured direct-child roots. */
export async function discoverApplications({ workspaceRoot = process.cwd(), applicationRoots, configFile = "creator-workspace.config.json" } = {}) {
  const root = path.resolve(workspaceRoot);
  if (!await isRealDirectory(root)) throw new Error("Workspace root must be an existing real directory.");
  let roots = applicationRoots;
  if (roots === undefined) {
    try {
      const configPath = resolveWithin(root, configFile, "Workspace configuration");
      const stat = await lstat(configPath);
      if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Workspace config must be a regular file.");
      const config = JSON.parse(await readFile(configPath, "utf8"));
      if (!config || typeof config !== "object" || Array.isArray(config) ||
          (config.applications !== undefined && (!config.applications || typeof config.applications !== "object" || Array.isArray(config.applications)))) {
        throw new Error("Workspace configuration must contain an applications object.");
      }
      roots = config.applications?.roots ?? DEFAULT_ROOTS;
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
      roots = DEFAULT_ROOTS;
    }
  }
  roots = validateRoots(roots);
  const applications = new Map();
  const add = app => {
    if (!app) return;
    const previous = applications.get(app.application.id);
    if (previous && previous.root !== app.root) throw new Error("Duplicate application ID discovered: " + app.application.id);
    applications.set(app.application.id, app);
  };

  add(await readCandidate(root));
  for (const relativeRoot of roots) {
    const directory = resolveWithin(root, relativeRoot, "Application discovery root");
    if (!await isRealDirectory(directory)) continue;
    const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) throw new Error("Application discovery does not follow symbolic links: " + path.join(directory, entry.name));
      if (entry.isDirectory()) add(await readCandidate(path.join(directory, entry.name)));
    }
  }
  return Object.freeze([...applications.values()].sort((a, b) => a.application.id.localeCompare(b.application.id)));
}

/** Resolve an application ID or an in-workspace package path to a validated application. */
export async function resolveApplication({ workspaceRoot = process.cwd(), selector, applications } = {}) {
  const root = path.resolve(workspaceRoot);
  if (selector !== undefined && selector !== null && selector !== "") {
    if (typeof selector !== "string") throw new TypeError("Application selector must be a string.");
    const looksLikePath = path.isAbsolute(selector) || path.win32.isAbsolute(selector) || selector.includes("/") || selector.includes("\\");
    if (looksLikePath) {
      const requested = path.resolve(root, selector);
      const relative = path.relative(root, requested);
      if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
        throw new Error("Application path must be inside the current workspace.");
      }
      const candidatePath = relative ? resolveWithin(root, relative, "Application selector") : root;
      if (await isRealDirectory(candidatePath)) {
        const direct = await readCandidate(candidatePath);
        if (direct) return direct;
      }
    }
    const available = applications || await discoverApplications({ workspaceRoot: root });
    const match = available.find(app => app.application.id === selector);
    if (match) return match;
    throw new Error("No Creator Workspace application matches --app " + selector + ".");
  }
  const available = applications || await discoverApplications({ workspaceRoot: root });
  if (available.length === 1) return available[0];
  if (!available.length) throw new Error("No Creator Workspace applications were discovered. Add an application contract or configure applications.roots in creator-workspace.config.json.");
  throw new Error("Multiple applications were discovered. Select one with --app <id-or-path>.");
}
