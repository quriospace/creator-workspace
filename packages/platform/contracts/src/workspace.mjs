import path from "node:path";
import { lstat, readFile } from "node:fs/promises";

export const WORKSPACE_CONTRACT_VERSION = 1;
const DEFAULT_APPLICATION_ROOTS = Object.freeze(["packages/apps", "apps"]);

function validateRelativePath(value, label, { allowParent = false } = {}) {
  if (typeof value !== "string" || !value.trim() || value.includes(String.fromCharCode(0)) ||
      path.isAbsolute(value) || path.win32.isAbsolute(value) || path.win32.parse(value).root ||
      (!allowParent && value.split(/[\\/]/).includes(".."))) {
    throw new TypeError(label + " must be a non-empty relative path.");
  }
  return value;
}

function validateRelativePaths(value, label, options = {}) {
  if (!Array.isArray(value)) throw new TypeError(label + " must be an array of relative paths.");
  const normalized = value.map((item, index) => validateRelativePath(item, label + "[" + index + "]", options));
  if (new Set(normalized.map(item => path.normalize(item))).size !== normalized.length) {
    throw new Error(label + " must not contain duplicate paths.");
  }
  return normalized;
}

function validateWorkspaces(value) {
  if (!Array.isArray(value)) throw new TypeError("creatorWorkspace.workspaces must be an array.");
  const seen = new Set();
  return value.map((entry, index) => {
    if (typeof entry === "string") {
      const workspacePath = validateRelativePath(entry, "creatorWorkspace.workspaces[" + index + "]", { allowParent: true });
      const key = path.normalize(workspacePath);
      if (seen.has(key)) throw new Error("creatorWorkspace.workspaces must not contain duplicate paths.");
      seen.add(key);
      return workspacePath;
    }
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new TypeError("creatorWorkspace.workspaces[" + index + "] must be a path or workspace source object.");
    }
    const workspacePath = validateRelativePath(entry.path, "creatorWorkspace.workspaces[" + index + "].path", { allowParent: true });
    const key = path.normalize(workspacePath);
    if (seen.has(key)) throw new Error("creatorWorkspace.workspaces must not contain duplicate paths.");
    seen.add(key);
    const repository = entry.repository;
    const revision = entry.ref;
    if (repository !== undefined || revision !== undefined) {
      if (typeof repository !== "string" || !(repository.split("/").length === 2 && repository.split("/").every(part => /^[A-Za-z0-9_.-]+$/.test(part))) ||
          typeof revision !== "string" || !(revision === "main" || /^[0-9a-f]{40}$/i.test(revision))) {
        throw new TypeError("Workspace source objects must provide a repository and either the main branch or a full 40-character commit ref.");
      }
    }
    return Object.freeze({
      path: workspacePath,
      ...(repository ? { repository, ref: revision } : {})
    });
  });
}

/** Validate workspace discovery and optional source metadata embedded in package.json. */
export function validateWorkspaceManifest(manifest) {
  const config = manifest?.creatorWorkspace;
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new TypeError("Workspace package.json must declare creatorWorkspace.");
  }
  if (config.contractVersion !== WORKSPACE_CONTRACT_VERSION) {
    throw new Error("Workspace must implement Creator Workspace workspace contract v" + WORKSPACE_CONTRACT_VERSION + ".");
  }
  const applications = config.applications ?? {};
  if (!applications || typeof applications !== "object" || Array.isArray(applications)) {
    throw new TypeError("creatorWorkspace.applications must be an object.");
  }
  const roots = validateRelativePaths(applications.roots ?? DEFAULT_APPLICATION_ROOTS, "creatorWorkspace.applications.roots");
  const workspaces = validateWorkspaces(config.workspaces ?? []);
  return Object.freeze({
    contractVersion: WORKSPACE_CONTRACT_VERSION,
    workspaces: Object.freeze(workspaces),
    applications: Object.freeze({ roots: Object.freeze(roots) })
  });
}

/** Read workspace configuration from the root package.json; undeclared workspaces use defaults. */
export async function readWorkspaceManifest(workspaceDirectory) {
  const manifestPath = path.join(path.resolve(workspaceDirectory), "package.json");
  let stat;
  try { stat = await lstat(manifestPath); }
  catch (error) {
    if (error?.code === "ENOENT") return Object.freeze({
      contractVersion: WORKSPACE_CONTRACT_VERSION,
      workspaces: Object.freeze([]),
      applications: Object.freeze({ roots: DEFAULT_APPLICATION_ROOTS })
    });
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Workspace package.json must be a regular file: " + manifestPath);
  let manifest;
  try { manifest = JSON.parse(await readFile(manifestPath, "utf8")); }
  catch (error) { throw new Error("Workspace package.json at " + workspaceDirectory + " is not valid JSON: " + error.message); }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new TypeError("Workspace package.json must contain a JSON object.");
  }
  if (manifest.creatorWorkspace === undefined) return Object.freeze({
    contractVersion: WORKSPACE_CONTRACT_VERSION,
    workspaces: Object.freeze([]),
    applications: Object.freeze({ roots: DEFAULT_APPLICATION_ROOTS })
  });
  return validateWorkspaceManifest(manifest);
}

export function getWorkspaceReferencePath(reference) {
  return typeof reference === "string" ? reference : reference.path;
}
