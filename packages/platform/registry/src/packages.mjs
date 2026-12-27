import path from "node:path";
import { lstat, readFile, readdir } from "node:fs/promises";
import { parseValidationChecks } from "./validation.mjs";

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

/** Discover every npm package and classify application packages through their app contract. */
export async function discoverPackages({ workspaceRoot = process.cwd() } = {}) {
  const root = path.resolve(workspaceRoot), files = await packageManifestFiles(path.join(root, "packages"));
  const packages = [], ids = new Map();
  for (const file of files.sort()) {
    const stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Package manifest must be a regular file: " + file);
    const directory = path.dirname(file), relative = path.relative(root, directory).split(path.sep).join("/");
    let manifest;
    try { manifest = JSON.parse(await readFile(file, "utf8")); }
    catch (error) { throw new Error(relative + ": invalid package.json: " + error.message); }
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) ||
        typeof manifest.name !== "string" || !manifest.name.trim() ||
        typeof manifest.version !== "string" || !manifest.version.trim()) throw new Error(relative + ": package.json must declare package name and version.");
    const validation = parseValidationChecks(manifest, relative);
    const entityType = manifest.creatorWorkspaceApp ? "app" : "package";
    const record = Object.freeze({ dir: directory, relative, manifest, id: manifest.name, entityType, validation });
    if (ids.has(record.id)) throw new Error("Duplicate package ID discovered: " + record.id);
    ids.set(record.id, record);
    packages.push(record);
  }
  return Object.freeze(packages);
}

/** Select ordinary packages; dependent expansion is opt-in. */
export function selectPackages(packages, { packageId, includeDependents = false } = {}) {
  const available = packages.filter(record => record.entityType === "package");
  if (!packageId) return Object.freeze([...available].sort((a, b) => a.relative.localeCompare(b.relative)));
  const target = available.find(record => record.id === packageId);
  if (!target) throw new Error("Unknown package ID: " + packageId);
  const selected = new Set([target]);
  if (includeDependents) {
    const byName = new Map(available.map(record => [record.id, record]));
    const dependents = new Map(available.map(record => [record, new Set()]));
    for (const record of available) {
      const dependencies = { ...record.manifest.dependencies, ...record.manifest.devDependencies };
      for (const name of Object.keys(dependencies)) {
        const dependency = byName.get(name);
        if (dependency) dependents.get(dependency).add(record);
      }
    }
    const pending = [target];
    while (pending.length) for (const dependent of dependents.get(pending.pop()) || []) {
      if (!selected.has(dependent)) { selected.add(dependent); pending.push(dependent); }
    }
  }
  return Object.freeze([...selected].sort((a, b) => a.relative.localeCompare(b.relative)));
}


/** Resolve exactly one ordinary package by its npm package ID. */
export async function resolvePackage({ workspaceRoot = process.cwd(), selector, packages } = {}) {
  if (typeof selector !== "string" || !selector.trim()) {
    throw new TypeError("Package resolution requires a non-empty --package selector.");
  }
  const available = packages || await discoverPackages({ workspaceRoot });
  const match = available.find(record => record.entityType === "package" && record.id === selector);
  if (!match) throw new Error("No Creator Workspace package matches --package " + selector + ".");
  return match;
}
