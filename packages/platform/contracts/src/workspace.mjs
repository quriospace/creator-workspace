import path from "node:path";
import { lstat, readFile } from "node:fs/promises";

export const WORKSPACE_CONTRACT_VERSION = 1;
const DEFAULT_APPLICATION_ROOTS = Object.freeze(["packages/apps", "apps"]);

function validateRelativePaths(value, label, { allowParent = false } = {}) {
  if (!Array.isArray(value) || !value.every(item =>
    typeof item === "string" && item.trim() && !item.includes(String.fromCharCode(0)) &&
    !path.isAbsolute(item) && !path.win32.isAbsolute(item) && !path.win32.parse(item).root &&
    (allowParent || !item.split(/[\\/]/).includes(".."))
  )) throw new TypeError(label + " must contain non-empty relative paths.");
  if (new Set(value.map(item => path.normalize(item))).size !== value.length) {
    throw new Error(label + " must not contain duplicate paths.");
  }
  return [...value];
}

/** Validate the workspace declaration embedded in a root package.json. */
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
  const workspaces = validateRelativePaths(config.workspaces ?? [], "creatorWorkspace.workspaces", { allowParent: true });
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
