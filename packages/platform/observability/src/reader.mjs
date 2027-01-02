import path from "node:path";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";

const MAX_TEXT_BYTES = 256 * 1024;
const SAFE_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$/;

function taskSegment(value) {
  const input = String(value);
  const slug = input.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "item";
  return slug + "-" + createHash("sha256").update(input).digest("hex").slice(0, 8);
}

function safeRelativeFile(value) {
  if (typeof value !== "string" || !value || path.isAbsolute(value) || path.win32.isAbsolute(value)) return null;
  const segments = value.replaceAll("\\", "/").split("/");
  return segments.some(segment => !segment || segment === "." || segment === "..") ? null : segments.join("/");
}

function safeOutputPath(value) {
  if (typeof value !== "string" || !value.trim() || path.isAbsolute(value) || path.win32.isAbsolute(value)) {
    throw new Error("Output directory must be a non-empty workspace-relative path.");
  }
  const segments = value.replaceAll("\\", "/").split("/");
  if (segments.some(segment => !segment || segment === "." || segment === "..")) {
    throw new Error("Output directory contains an unsafe path segment.");
  }
  return segments.join("/");
}

async function assertDirectoryTree(workspaceRoot, outputDirectory) {
  const relativePath = safeOutputPath(outputDirectory);
  const root = path.resolve(workspaceRoot);
  const target = path.resolve(root, relativePath);
  if (!target.startsWith(root + path.sep)) throw new Error("Output directory must remain inside the workspace.");
  let current = root;
  for (const segment of relativePath.split("/")) {
    current = path.join(current, segment);
    try {
      const stat = await lstat(current);
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        throw new Error("Output directories must be regular directories without symbolic links.");
      }
    } catch (error) {
      if (error?.code === "ENOENT") return target;
      throw error;
    }
  }
  return target;
}

async function directoryEntries(directory) {
  try {
    const stat = await lstat(directory);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error("Observability output contains a symbolic link or non-directory entry.");
    }
    const entries = await readdir(directory, { withFileTypes: true });
    const result = [];
    for (const entry of entries) {
      if (entry.isSymbolicLink()) throw new Error("Observability output contains a symbolic link: " + entry.name);
      if (entry.isDirectory()) result.push(entry.name);
      else throw new Error("Observability output contains an unsupported entry: " + entry.name);
    }
    return result.sort().reverse();
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

async function regularFile(file) {
  try {
    const stat = await lstat(file);
    return stat.isFile() && !stat.isSymbolicLink() ? stat : null;
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

async function readText(runDirectory, relativeFile) {
  const target = path.join(runDirectory, relativeFile);
  const segments = relativeFile.split("/");
  let parent = runDirectory;
  for (const segment of segments.slice(0, -1)) {
    parent = path.join(parent, segment);
    try {
      const stat = await lstat(parent);
      if (stat.isSymbolicLink() || !stat.isDirectory()) return null;
    } catch (error) {
      if (error?.code === "ENOENT") return null;
      throw error;
    }
  }
  const stat = await regularFile(target);
  if (!stat) return null;
  const content = await readFile(target, "utf8");
  return content.length > MAX_TEXT_BYTES
    ? "[truncated to last " + MAX_TEXT_BYTES + " characters]\n" + content.slice(-MAX_TEXT_BYTES)
    : content;
}

async function readJson(file) {
  const stat = await regularFile(file);
  if (!stat) return null;
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return { invalid: true, message: "File is not valid JSON." };
  }
}

function parseEvents(content) {
  if (!content) return [];
  return content.split(/\r?\n/).filter(Boolean).map((line, index) => {
    try { return JSON.parse(line); }
    catch { return { type: "parse.error", message: "Invalid JSON on line " + (index + 1), raw: line }; }
  });
}

async function readWorkspaceSummary(outputRoot, id) {
  if (!SAFE_ID.test(id) || id === "." || id === "..") return null;
  const directory = path.join(outputRoot, "workspace-runs", id);
  try {
    const directoryStat = await lstat(directory);
    if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) {
      throw new Error("Workspace run must be a regular directory.");
    }
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
  const summaryFile = path.join(directory, "summary.json");
  const stat = await regularFile(summaryFile);
  if (!stat) return null;
  return readJson(summaryFile);
}

async function listRuns(outputRoot) {
  const runIds = await directoryEntries(path.join(outputRoot, "runs"));
  const runs = [];
  for (const id of runIds) {
    const directory = path.join(outputRoot, "runs", id);
    const manifest = await readJson(path.join(directory, "manifest.json"));
    if (!manifest) continue;
    runs.push({
      id,
      command: manifest.command || id,
      status: manifest.status || "unknown",
      startedAt: manifest.startedAt || null,
      completedAt: manifest.completedAt || null,
      eventCount: manifest.eventCount ?? null,
      taskCount: Array.isArray(manifest.tasks) ? manifest.tasks.length : 0,
      storageErrorCount: Array.isArray(manifest.storageErrors) ? manifest.storageErrors.length : null
    });
  }

  const workspaceIds = await directoryEntries(path.join(outputRoot, "workspace-runs"));
  const workspaceRuns = [];
  for (const id of workspaceIds) {
    const summary = await readWorkspaceSummary(outputRoot, id);
    if (!summary) continue;
    workspaceRuns.push({
      id,
      name: summary.name || id,
      status: summary.status || "unknown",
      startedAt: summary.startedAt || null,
      completedAt: summary.completedAt || null,
      stepCount: Array.isArray(summary.steps) ? summary.steps.length : 0,
      observabilityRuns: Array.isArray(summary.observabilityRuns) ? summary.observabilityRuns : []
    });
  }
  return { runs, workspaceRuns };
}

async function readRun(outputRoot, id) {
  if (!SAFE_ID.test(id) || id === "." || id === "..") return null;
  const directory = path.join(outputRoot, "runs", id);
  try {
    const runStat = await lstat(directory);
    if (runStat.isSymbolicLink() || !runStat.isDirectory()) throw new Error("Observability run must be a regular directory.");
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
  if (!await regularFile(path.join(directory, "manifest.json"))) return null;
  const manifest = await readJson(path.join(directory, "manifest.json"));
  const eventsText = await readText(directory, "events.jsonl");
  const files = {};
  const schemaVersion = manifest?.schemaVersion || 1;
  if (schemaVersion === 2) {
    const result = await readText(directory, "result.json");
    if (result !== null) files["result.json"] = result;
    for (const task of Array.isArray(manifest.tasks) ? manifest.tasks : []) {
      if (typeof task.taskId !== "string") continue;
      const prefix = "tasks/" + taskSegment(task.taskId) + "/";
      for (const name of ["task.json", "stdout.log", "stderr.log"]) {
        const relativeFile = prefix + name;
        const content = await readText(directory, relativeFile);
        if (content !== null) files[relativeFile] = content;
      }
    }
    for (const artifact of Array.isArray(manifest.artifacts) ? manifest.artifacts : []) {
      const relativeFile = safeRelativeFile(artifact.path);
      if (!relativeFile) continue;
      const content = await readText(directory, relativeFile);
      if (content !== null) files[relativeFile] = content;
    }
  } else {
    for (const file of ["command/stdout.log", "command/stderr.log", "command/result.json"]) {
      const content = await readText(directory, file);
      if (content !== null) files[file] = content;
    }
    for (const group of ["operations", "checks", "packages"]) {
      const groupPath = path.join(directory, group);
      const ids = await directoryEntries(groupPath);
      for (const childId of ids) {
        if (!SAFE_ID.test(childId)) continue;
        for (const name of ["events.jsonl", "stdout.log", "stderr.log", "result.json"]) {
          const relativeFile = group + "/" + childId + "/" + name;
          const content = await readText(directory, relativeFile);
          if (content !== null) files[relativeFile] = content;
        }
      }
    }
  }
  return { id, manifest, events: parseEvents(eventsText), files };
}

/** Public read-only API for persisted observability output. */
export async function createObservabilityReader({ workspaceRoot = process.cwd(), outputDirectory = ".output" } = {}) {
  const outputRoot = await assertDirectoryTree(workspaceRoot, outputDirectory);
  return Object.freeze({
    listRuns: () => listRuns(outputRoot),
    readRun: id => readRun(outputRoot, id),
    readWorkspaceRun: id => readWorkspaceSummary(outputRoot, id)
  });
}
