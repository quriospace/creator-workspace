import path from "node:path";
import { randomUUID } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { readApplicationManifest, resolveWithin } from "@creator-workspace/platform-contracts";
import { buildApplication } from "@creator-workspace/platform-build";
import { deployApplication } from "@creator-workspace/platform-deployment";
import { runLocalTests, runLiveTests } from "@creator-workspace/platform-testing";
import { runMigrations } from "@creator-workspace/platform-migrations";

const DEFAULT_ROOTS = Object.freeze(["packages/apps", "apps"]);
const HANDLERS = Object.freeze({
  build: buildApplication,
  test: runLocalTests,
  "test:live": runLiveTests,
  deploy: deployApplication,
  "migrate:plan": options => runMigrations({ ...options, mode: "plan" }),
  "migrate:apply": options => runMigrations({ ...options, mode: "apply" })
});

async function readJson(file, label) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error) { throw new Error(label + " is not valid JSON: " + error.message); }
}

function validateRoots(value) {
  if (!Array.isArray(value) || !value.every(item =>
    typeof item === "string" && item.trim() && !path.isAbsolute(item) &&
    !path.win32.isAbsolute(item) && !item.split(/[\\/]/).includes("..")
  )) throw new TypeError("applications.roots must be an array of safe relative directory paths.");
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
  const manifest = await readJson(manifestPath, "Application package.json at " + directory);
  if (manifest.creatorWorkspace === undefined) return null;
  return readApplicationManifest(directory);
}

/**
 * Discover contract-v2 applications in this repository.
 * Roots contain direct application directories; installed dependencies are never scanned.
 */
export async function discoverApplications({ workspaceRoot = process.cwd(), applicationRoots, configFile = "creator-workspace.config.json" } = {}) {
  const root = path.resolve(workspaceRoot);
  if (!await isRealDirectory(root)) throw new Error("Workspace root must be an existing real directory.");
  let roots = applicationRoots;
  if (roots === undefined) {
    const configPath = path.resolve(root, configFile);
    try {
      const stat = await lstat(configPath);
      if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Workspace config must be a regular file.");
      const config = await readJson(configPath, "Workspace configuration");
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
      if (!entry.isDirectory()) continue;
      add(await readCandidate(path.join(directory, entry.name)));
    }
  }
  return Object.freeze([...applications.values()].sort((a, b) => a.application.id.localeCompare(b.application.id)));
}

export async function resolveApplication({ workspaceRoot = process.cwd(), selector, applications } = {}) {
  const root = path.resolve(workspaceRoot);
  if (selector) {
    const requested = path.resolve(root, selector);
    const relative = path.relative(root, requested);
    if (relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))) {
      const candidatePath = relative ? resolveWithin(root, relative, "Application selector") : root;
      if (await isRealDirectory(candidatePath)) {
        const direct = await readCandidate(candidatePath);
        if (direct) return direct;
      }
    } else {
      throw new Error("Application path must be inside the current workspace.");
    }
    const available = applications || await discoverApplications({ workspaceRoot: root });
    const byId = available.find(app => app.application.id === selector);
    if (byId) return byId;
    throw new Error("No Creator Workspace application matches --app " + selector + ".");
  }
  const available = applications || await discoverApplications({ workspaceRoot: root });
  if (available.length === 1) return available[0];
  if (available.length === 0) throw new Error("No Creator Workspace applications were discovered. Add an application contract or configure applications.roots in creator-workspace.config.json.");
  throw new Error("Multiple applications were discovered. Select one with --app <id-or-path>, or use --all for build/test.");
}

export async function runWorkspaceOperation({ operation, workspaceRoot = process.cwd(), selector, all = false, onEvent, ...options } = {}) {
  const handler = HANDLERS[operation];
  if (!handler) throw new Error("Unsupported workspace operation: " + String(operation));
  if (all && !["build", "test"].includes(operation)) throw new Error("--all is supported only for build and test; deployment and migration require one explicitly selected application.");
  const selected = all
    ? await discoverApplications({ workspaceRoot })
    : [await resolveApplication({ workspaceRoot, selector })];
  if (selected.length === 0) throw new Error("No applications were selected.");
  const results = [];
  for (const application of selected) {
    const currentOperationId = randomUUID();
    await onEvent?.({ phase: "started", application, operationId: currentOperationId });
    try {
      const result = await handler({ ...options, applicationDirectory: application.root, operationId: currentOperationId });
      await onEvent?.({ phase: "completed", application, operationId: currentOperationId, result });
      results.push(Object.freeze({ application: application.application, root: application.root, result }));
    } catch (error) {
      await onEvent?.({ phase: "failed", application, operationId: currentOperationId, error });
      throw error;
    }
  }
  return Object.freeze(results);
}
