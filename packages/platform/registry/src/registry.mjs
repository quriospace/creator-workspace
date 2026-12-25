import path from "node:path";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { readApplicationManifest, resolveWithin } from "@creator-workspace/platform-contracts";

const DEFAULT_ROOTS = Object.freeze(["packages/apps", "apps"]);
const DEFAULT_CONFIG = "creator-workspace.config.json";

function validateRoots(value) {
  if (!Array.isArray(value) || !value.every(item =>
    typeof item === "string" && item.trim() &&
    !path.isAbsolute(item) && !path.win32.isAbsolute(item) &&
    !item.split(/[\\/]/).includes("..")
  )) throw new TypeError("applications.roots must be safe relative directory paths.");
  if (new Set(value).size !== value.length) throw new Error("applications.roots must not contain duplicates.");
  return value;
}

function validateWorkspaceReferences(value) {
  if (!Array.isArray(value) || !value.every(item =>
    typeof item === "string" && item.trim() && !item.includes(String.fromCharCode(0)) &&
    !path.isAbsolute(item) && !path.win32.isAbsolute(item) && !path.win32.parse(item).root
  )) throw new TypeError("workspaces must be an array of non-empty relative workspace paths.");
  if (new Set(value.map(item => path.normalize(item))).size !== value.length) {
    throw new Error("workspaces must not contain duplicate paths.");
  }
  return value;
}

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

async function readWorkspaceConfiguration(root, configFile = DEFAULT_CONFIG) {
  const configPath = resolveWithin(root, configFile, "Workspace configuration");
  let stat;
  try { stat = await lstat(configPath); }
  catch (error) {
    if (error?.code === "ENOENT") return { applicationRoots: DEFAULT_ROOTS, workspaces: [] };
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Workspace config must be a regular file: " + configPath);
  let config;
  try { config = JSON.parse(await readFile(configPath, "utf8")); }
  catch (error) { throw new Error("Workspace configuration at " + configPath + " is not valid JSON: " + error.message); }
  if (!config || typeof config !== "object" || Array.isArray(config) ||
      (config.applications !== undefined && (!config.applications || typeof config.applications !== "object" || Array.isArray(config.applications)))) {
    throw new Error("Workspace configuration must be an object with an optional applications object.");
  }
  return {
    applicationRoots: validateRoots(config.applications?.roots ?? DEFAULT_ROOTS),
    workspaces: validateWorkspaceReferences(config.workspaces ?? [])
  };
}

/** Resolve the declared workspace graph. References are relative to the declaring workspace. */
async function discoverWorkspaceRoots({ workspaceRoot = process.cwd(), applicationRoots, configFile = DEFAULT_CONFIG } = {}) {
  const requestedRoot = path.resolve(workspaceRoot);
  if (!await isRealDirectory(requestedRoot)) throw new Error("Workspace root must be an existing real directory.");
  const primaryRoot = await realpath(requestedRoot);
  const pending = [requestedRoot], visited = new Set(), workspaces = [];
  while (pending.length) {
    const requested = pending.shift();
    if (!await isRealDirectory(requested)) {
      throw new Error("Additional workspace must be an existing real directory: " + requested);
    }
    const root = await realpath(requested);
    if (visited.has(root)) continue;
    visited.add(root);
    const config = await readWorkspaceConfiguration(root, configFile);
    workspaces.push(Object.freeze({
      root,
      applicationRoots: root === primaryRoot && applicationRoots !== undefined
        ? validateRoots(applicationRoots)
        : config.applicationRoots
    }));
    for (const reference of config.workspaces) pending.push(path.resolve(root, reference));
  }
  return Object.freeze(workspaces);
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

/** Discover contract-v2 applications across the current workspace and its declared workspace graph. */
export async function discoverApplications({ workspaceRoot = process.cwd(), applicationRoots, configFile = DEFAULT_CONFIG } = {}) {
  const primaryRoot = path.resolve(workspaceRoot);
  const workspaces = await discoverWorkspaceRoots({ workspaceRoot: primaryRoot, applicationRoots, configFile });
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
      const directory = resolveWithin(workspace.root, relativeRoot, "Application discovery root");
      if (!await isRealDirectory(directory)) continue;
      const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (entry.isSymbolicLink()) throw new Error("Application discovery does not follow symbolic links: " + path.join(directory, entry.name));
        if (entry.isDirectory()) add(await readCandidate(path.join(directory, entry.name)), workspace);
      }
    }
  }
  return Object.freeze([...applications.values()].sort((a, b) => a.application.id.localeCompare(b.application.id)));
}

/** Resolve an application ID or a path relative to any registered workspace. */
export async function resolveApplication({ workspaceRoot = process.cwd(), selector, applications, applicationRoots, configFile = DEFAULT_CONFIG } = {}) {
  const root = path.resolve(workspaceRoot);
  if (selector !== undefined && selector !== null && selector !== "") {
    if (typeof selector !== "string") throw new TypeError("Application selector must be a string.");
    const looksLikePath = path.isAbsolute(selector) || path.win32.isAbsolute(selector) || selector.includes("/") || selector.includes("\\");
    if (looksLikePath) {
      const workspaces = await discoverWorkspaceRoots({ workspaceRoot: root, applicationRoots, configFile });
      for (const workspace of workspaces) {
        const requested = path.resolve(workspace.root, selector);
        const relative = path.relative(workspace.root, requested);
        if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) continue;
        const candidatePath = relative ? resolveWithin(workspace.root, relative, "Application selector") : workspace.root;
        if (await isRealDirectory(candidatePath)) {
          const direct = await readCandidate(candidatePath);
          if (direct) return Object.freeze({
            ...direct,
            workspaceRoot: workspace.root,
            workspacePath: path.relative(root, workspace.root) || "."
          });
        }
      }
      throw new Error("Application path did not resolve inside a registered workspace: " + selector + ".");
    }
    const available = applications || await discoverApplications({ workspaceRoot: root, applicationRoots, configFile });
    const match = available.find(app => app.application.id === selector);
    if (match) return match;
    throw new Error("No Creator Workspace application matches --app " + selector + ".");
  }
  const available = applications || await discoverApplications({ workspaceRoot: root, applicationRoots, configFile });
  if (available.length === 1) return available[0];
  if (!available.length) throw new Error("No Creator Workspace applications were discovered. Add an application contract or configure applications.roots/workspaces in creator-workspace.config.json.");
  throw new Error("Multiple applications were discovered. Select one with --app <id-or-path>.");
}

const VALIDATION_GROUP = /^[a-z][a-z0-9-]*$/;

function validationDeclaration(manifest, relative) {
  const declared = manifest.creatorWorkspaceValidation;
  if (declared === undefined) {
    throw new Error(relative + ": creatorWorkspaceValidation declaration is required.");
  }
  if (!declared || typeof declared !== "object" || Array.isArray(declared) ||
      !declared.groups || typeof declared.groups !== "object" || Array.isArray(declared.groups)) {
    throw new Error(relative + ": invalid creatorWorkspaceValidation declaration.");
  }
  if (Object.hasOwn(declared.groups, "all")) {
    throw new Error(relative + ": remove the declared all group; it is derived automatically.");
  }
  const groups = {};
  for (const [name, scripts] of Object.entries(declared.groups)) {
    if (!VALIDATION_GROUP.test(name) || !Array.isArray(scripts)) {
      throw new Error(relative + ": validation groups must be named arrays.");
    }
    for (const script of scripts) {
      if (typeof script !== "string" || !manifest.scripts?.[script]) {
        throw new Error(relative + ": validation script " + String(script) + " is missing.");
      }
    }
    groups[name] = [...scripts];
  }
  groups.browser ??= [];
  if (!Array.isArray(groups.must) || !groups.must.length) {
    throw new Error(relative + ": must validation group is empty.");
  }
  return { groups, all: [...new Set(Object.values(groups).flat())] };
}

async function packageManifestFiles(directory) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error?.code === "ENOENT") return []; throw error; }
  const files = [];
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".cache") continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) files.push(...await packageManifestFiles(absolute));
    else if (entry.isFile() && entry.name === "package.json") files.push(absolute);
  }
  return files;
}

/** Discover package manifests and their declared validation checks. */
export async function discoverValidationPackages({ workspaceRoot = process.cwd() } = {}) {
  const root = path.resolve(workspaceRoot);
  const packageRoot = path.join(root, "packages");
  const files = await packageManifestFiles(packageRoot);
  const packages = [];
  const ids = new Map();
  for (const file of files.sort()) {
    const stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Package manifest must be a regular file: " + file);
    const directory = path.dirname(file);
    const relative = path.relative(root, directory).split(path.sep).join("/");
    let manifest;
    try { manifest = JSON.parse(await readFile(file, "utf8")); }
    catch (error) { throw new Error(relative + ": invalid package.json: " + error.message); }
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) ||
        typeof manifest.name !== "string" || !manifest.name.trim()) {
      throw new Error(relative + ": package.json must declare a package name.");
    }
    const validation = validationDeclaration(manifest, relative);
    const record = Object.freeze({ dir: directory, relative, manifest, id: manifest.name, validation });
    for (const id of [manifest.name, manifest.creatorWorkspace?.id].filter(value => typeof value === "string" && value)) {
      const previous = ids.get(id);
      if (previous && previous !== record) throw new Error("Duplicate package ID discovered: " + id);
      ids.set(id, record);
    }
    packages.push(record);
  }
  if (!packages.length) throw new Error("No packages found under packages/.");
  return Object.freeze(packages);
}

/** Select every package, or one package and its declared transitive dependents. */
export function selectValidationPackages(packages, { packageId, includeDependents = true } = {}) {
  if (!packageId) return Object.freeze([...packages].sort((a, b) => a.relative.localeCompare(b.relative)));
  const target = packages.find(record => record.id === packageId || record.manifest.creatorWorkspace?.id === packageId);
  if (!target) throw new Error("Unknown package ID: " + packageId);
  const selected = new Set([target]);
  if (includeDependents) {
    const byName = new Map(packages.map(record => [record.id, record]));
    const dependents = new Map(packages.map(record => [record, new Set()]));
    for (const record of packages) {
      const dependencies = { ...record.manifest.dependencies, ...record.manifest.devDependencies };
      for (const name of Object.keys(dependencies)) {
        const dependency = byName.get(name);
        if (dependency) dependents.get(dependency).add(record);
      }
    }
    const pending = [target];
    while (pending.length) {
      for (const dependent of dependents.get(pending.pop()) || []) {
        if (!selected.has(dependent)) { selected.add(dependent); pending.push(dependent); }
      }
    }
  }
  return Object.freeze([...selected].sort((a, b) => a.relative.localeCompare(b.relative)));
}

/** Return a package's declared group or the derived deduplicated all-check union. */
export function getValidationChecks(record, group = "must") {
  if (group === "all") return record.validation.all;
  const checks = record.validation.groups[group];
  if (!checks) throw new Error("Unknown validation group: " + group);
  return checks;
}

