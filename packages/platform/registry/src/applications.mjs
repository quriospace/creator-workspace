import path from "node:path";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { readApplicationManifest, resolveWithin } from "@creator-workspace/platform-contracts";
import { discoverWorkspaceRoots, inspectWorkspaceReference } from "./workspaces.mjs";

async function isRealDirectory(directory) {
  try {
    const stat = await lstat(directory);
    if (stat.isSymbolicLink()) throw new Error("Workspace/application discovery does not follow symbolic links: " + directory);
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
  if (manifest.creatorWorkspaceApp === undefined) return null;
  return readApplicationManifest(directory);
}

/** Discover contract-v2 applications across the current workspace and its declared workspace graph. */
export async function discoverApplications({ workspaceRoot = process.cwd(), applicationRoots, workspace } = {}) {
  const primaryRoot = await realpath(path.resolve(workspace?.root || workspaceRoot));
  const workspaces = await discoverWorkspaceRoots({ workspaceRoot: primaryRoot, applicationRoots });
  const applications = new Map();
  const add = (app, workspace) => {
    if (!app) return;
    const record = Object.freeze({
      ...app,
      workspaceRoot: workspace.root,
      workspacePath: path.relative(primaryRoot, workspace.root) || "."
    });
    const previous = applications.get(app.application.id);
    if (previous && previous.root !== app.root) {
      throw new Error("Duplicate application ID discovered: " + app.application.id +
        " (" + previous.root + " and " + app.root + ").");
    }
    applications.set(app.application.id, record);
  };

  for (const workspace of workspaces) {
    add(await readCandidate(workspace.root), workspace);
    for (const relativeRoot of workspace.applicationRoots) {
      const inspectedRoot = await inspectWorkspaceReference(workspace.root, relativeRoot, { allowMissing: true });
      if (!inspectedRoot.exists) continue;
      const directory = inspectedRoot.path;
      const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (entry.isSymbolicLink()) throw new Error("Application discovery does not follow symbolic links: " + path.join(directory, entry.name));
        if (entry.isDirectory()) add(await readCandidate(path.join(directory, entry.name)), workspace);
      }
    }
  }
  return Object.freeze([...applications.values()]
    .filter(app => !workspace || app.workspaceRoot === workspace.root)
    .sort((a, b) => a.application.id.localeCompare(b.application.id)));
}

/** Resolve an application ID or a path relative to any registered workspace. */
export async function resolveApplication({
  workspaceRoot = process.cwd(), selector, applications, applicationRoots, workspace
} = {}) {
  const root = await realpath(path.resolve(workspace?.root || workspaceRoot));
  if (selector !== undefined && selector !== null && selector !== "") {
    if (typeof selector !== "string") throw new TypeError("Application selector must be a string.");
    const looksLikePath = path.isAbsolute(selector) || path.win32.isAbsolute(selector) ||
      selector.includes("/") || selector.includes("\\");
    if (selector.startsWith("@")) {
      const discovered = applications || await discoverApplications({ workspaceRoot: root, applicationRoots, workspace });
      const available = workspace ? discovered.filter(app => app.workspaceRoot === workspace.root) : discovered;
      const match = available.find(app => app.application.name === selector);
      if (match) return match;
    }
    if (looksLikePath) {
      const workspaces = await discoverWorkspaceRoots({ workspaceRoot: root, applicationRoots });
      for (const registeredWorkspace of workspaces) {
        const requested = path.resolve(registeredWorkspace.root, selector);
        const relative = path.relative(registeredWorkspace.root, requested);
        if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) continue;
        const candidatePath = relative
          ? resolveWithin(registeredWorkspace.root, relative, "Application selector")
          : registeredWorkspace.root;
        if (await isRealDirectory(candidatePath)) {
          const direct = await readCandidate(candidatePath);
          if (direct) {
            const resolved = Object.freeze({
              ...direct,
              workspaceRoot: registeredWorkspace.root,
              workspacePath: path.relative(root, registeredWorkspace.root) || "."
            });
            if (workspace && resolved.workspaceRoot !== workspace.root) {
              throw new Error("Application " + resolved.application.id + " does not belong to workspace " + workspace.name + ".");
            }
            return resolved;
          }
        }
      }
      throw new Error("Application path did not resolve inside a registered workspace: " + selector + ".");
    }
    const discovered = applications || await discoverApplications({ workspaceRoot: root, applicationRoots, workspace });
    const available = workspace ? discovered.filter(app => app.workspaceRoot === workspace.root) : discovered;
    const match = available.find(app => app.application.id === selector || app.application.name === selector);
    if (match) return match;
    throw new Error("No Creator Workspace application matches --app " + selector + ".");
  }
  const discovered = applications || await discoverApplications({ workspaceRoot: root, applicationRoots, workspace });
  const available = workspace ? discovered.filter(app => app.workspaceRoot === workspace.root) : discovered;
  if (available.length === 1) return available[0];
  if (!available.length) {
    throw new Error(
      "No Creator Workspace applications were discovered. Add an application contract or configure " +
      "applications.roots/workspaces in the root package.json creatorWorkspace manifest."
    );
  }
  throw new Error("Multiple applications were discovered. Select one with --app <id-or-path>.");
}
