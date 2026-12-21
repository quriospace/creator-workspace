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


const VALIDATION_GROUP = /^[a-z][a-z0-9-]*$/;

function validationDeclaration(manifest, relative) {
  const declared = manifest.creatorWorkspaceValidation;
  if (declared === undefined) {
    const must = manifest.scripts?.test ? ["test"] : [];
    if (manifest.creatorWorkspace?.contractVersion === 2 && manifest.scripts?.build) must.push("build");
    const browser = manifest.scripts?.["test:browser"] ? ["test:browser"] : [];
    if (!must.length) throw new Error(relative + ": must validation group is empty.");
    return { watch: [], groups: { must, browser }, all: [...new Set([...must, ...browser])] };
  }
  if (!declared || typeof declared !== "object" || Array.isArray(declared) ||
      !Array.isArray(declared.watch) ||
      !declared.watch.every(pattern => typeof pattern === "string" && pattern.length &&
        !path.isAbsolute(pattern) && !path.win32.isAbsolute(pattern) &&
        !pattern.includes("\\") && !pattern.split("/").includes("..")) ||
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
  return { watch: [...declared.watch], groups, all: [...new Set(Object.values(groups).flat())] };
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

/** Resolve local file: dependencies and select packages changed directly or depending on them. */
export function selectAffectedValidationPackages(packages, files, { runAll = false, packageId, includeDependents = true, changedScope = false } = {}) {
  const byDirectory = new Map(packages.map(record => [path.resolve(record.dir), record]));
  const dependents = new Map(packages.map(record => [record, new Set()]));
  for (const record of packages) {
    const dependencies = {
      ...record.manifest.dependencies,
      ...record.manifest.devDependencies
    };
    for (const specifier of Object.values(dependencies)) {
      if (typeof specifier !== "string" || !specifier.startsWith("file:")) continue;
      const dependency = byDirectory.get(path.resolve(record.dir, specifier.slice(5)));
      if (dependency) dependents.get(dependency).add(record);
    }
  }
  const selected = new Set();
  if (packageId) {
    const target = packages.find(record =>
      record.id === packageId || record.manifest.creatorWorkspace?.id === packageId
    );
    if (!target) throw new Error("Unknown package ID: " + packageId);
    selected.add(target);
  } else if (runAll || (!changedScope && !files?.length)) {
    for (const record of packages) selected.add(record);
  } else {
    let unknown = false;
    for (const raw of files) {
      const file = raw.replaceAll("\\", "/").replace(/^\.\//, "");
      let matched = false;
      for (const record of packages) {
        if (file === record.relative || file.startsWith(record.relative + "/") ||
            record.validation.watch.some(pattern => matchesValidationPattern(file, pattern))) {
          selected.add(record);
          matched = true;
        }
      }
      if (!matched) unknown = true;
    }
    if (unknown) for (const record of packages) selected.add(record);
  }
  if (includeDependents) {
    const pending = [...selected];
    while (pending.length) {
      const record = pending.pop();
      for (const dependent of dependents.get(record) || []) {
        if (!selected.has(dependent)) { selected.add(dependent); pending.push(dependent); }
      }
    }
  }
  return Object.freeze([...selected].sort((a, b) => a.relative.localeCompare(b.relative)));
}

/** Return a package's declared tier or the derived deduplicated all-check union. */
export function getValidationChecks(record, variant = "must") {
  if (variant === "all") return record.validation.all;
  const checks = record.validation.groups[variant];
  if (!checks) throw new Error("Unknown validation tier: " + variant);
  return checks;
}

/** Match repository-relative watch patterns using the package validation glob rules. */
export function matchesValidationPattern(file, pattern) {
  let source = "^";
  const special = new Set([".", "^", "$", "+", "?", "(", ")", "[", "]", "{", "}", "|", "\\"]);
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index], next = pattern[index + 1];
    if (character === "*" && next === "*") {
      index += 1;
      if (pattern[index + 1] === "/") { index += 1; source += "(?:.*/)?"; }
      else source += ".*";
    } else if (character === "*") source += "[^/]*";
    else if (character === "?") source += "[^/]";
    else source += special.has(character) ? "\\" + character : character;
  }
  return new RegExp(source + "$").test(file.replaceAll("\\", "/").replace(/^\.\//, ""));
}
