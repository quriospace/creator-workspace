import path from "node:path";
import { lstat, readFile, readdir } from "node:fs/promises";

const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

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
        typeof manifest.name !== "string" || !PACKAGE_NAME.test(manifest.name) ||
        typeof manifest.version !== "string" || !SEMVER.test(manifest.version)) {
      throw new Error(relative + ": package.json must declare a valid npm package name and semantic version.");
    }
    const entityType = manifest.creatorWorkspaceApp ? "app" : "package";
    const record = Object.freeze({ dir: directory, relative, manifest, id: manifest.name, entityType });
    if (ids.has(record.id)) throw new Error("Duplicate package ID discovered: " + record.id);
    ids.set(record.id, record);
    packages.push(record);
  }
  return Object.freeze(packages);
}

function packageMatchesSelector(record, selector) {
  return record.id === selector || record.id.split("/").at(-1) === selector;
}

function resolvePackageRecord(available, selector) {
  const matches = available.filter(record => record.entityType === "package" && packageMatchesSelector(record, selector));
  if (matches.length > 1) {
    throw new Error("Package selector " + selector + " is ambiguous; use its full npm package name.");
  }
  if (!matches.length) throw new Error("No Creator Workspace package matches --package " + selector + ".");
  return matches[0];
}

/** Select all ordinary packages or one package by npm name or unscoped name. */
export function selectPackages(packages, { packageId } = {}) {
  const available = packages.filter(record => record.entityType === "package");
  if (!packageId) return Object.freeze([...available].sort((a, b) => a.relative.localeCompare(b.relative)));
  return Object.freeze([resolvePackageRecord(available, packageId)]);
}

/** Resolve exactly one ordinary package by npm name or unscoped name. */
export async function resolvePackage({ workspaceRoot = process.cwd(), selector, packages } = {}) {
  if (typeof selector !== "string" || !selector.trim()) {
    throw new TypeError("Package resolution requires a non-empty --package selector.");
  }
  const available = packages || await discoverPackages({ workspaceRoot });
  return resolvePackageRecord(available, selector);
}
