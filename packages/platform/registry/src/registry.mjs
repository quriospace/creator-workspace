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

/** Resolve an explicit application directory, application ID, or in-workspace package path. */
export async function resolveApplication({ workspaceRoot = process.cwd(), selector, applicationDirectory, applications } = {}) {
  const root = path.resolve(workspaceRoot);
  if (applicationDirectory !== undefined && applicationDirectory !== null && applicationDirectory !== "") {
    if (selector !== undefined && selector !== null && selector !== "") {
      throw new Error("Use either --app or --app-dir, not both.");
    }
    if (typeof applicationDirectory !== "string") throw new TypeError("Application directory must be a path string.");
    const requested = path.resolve(applicationDirectory);
    if (!await isRealDirectory(requested)) {
      throw new Error("Application directory must be an existing real directory: " + requested);
    }
    const application = await readCandidate(requested);
    if (!application) {
      throw new Error("Application directory does not contain a valid Creator Workspace application manifest: " + requested);
    }
    return application;
  }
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

