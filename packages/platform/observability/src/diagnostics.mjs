import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";

async function listRegularFiles(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const name = prefix ? prefix + "/" + entry.name : entry.name;
    const full = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Diagnostics contain a symbolic link: " + name);
    if (entry.isDirectory()) files.push(...await listRegularFiles(full, name));
    else if (entry.isFile()) files.push(name);
    else throw new Error("Diagnostics contain an unsupported entry: " + name);
  }
  return files.sort();
}

/**
 * Verify a downloaded or locally captured diagnostics directory and calculate
 * a deterministic SHA-256 inventory over every regular file.
 */
export async function verifyDiagnostics(directory, { allowActiveRunId } = {}) {
  const rootStat = await lstat(directory);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new Error("Diagnostics root must be a regular directory.");
  }

  const runsDirectory = path.join(directory, "runs");
  const runsStat = await lstat(runsDirectory).catch(() => null);
  if (!runsStat || runsStat.isSymbolicLink() || !runsStat.isDirectory()) {
    throw new Error("The CLI did not create a regular runs directory.");
  }

  const entries = await readdir(runsDirectory, { withFileTypes: true });
  const runs = [];
  let activeRunFound = !allowActiveRunId;
  for (const entry of entries) {
    if (entry.isSymbolicLink()) throw new Error("Diagnostics contain a symbolic link: runs/" + entry.name);
    if (entry.isDirectory()) runs.push(entry.name);
    else throw new Error("Diagnostics contain an unsupported entry: runs/" + entry.name);
  }
  runs.sort();
  if (!runs.length) throw new Error("No CLI observability run was created.");

  for (const name of runs) {
    const run = path.join(runsDirectory, name);
    for (const file of ["manifest.json", "events.jsonl", "command/stdout.log", "command/stderr.log"]) {
      const target = path.join(run, file);
      const stat = await lstat(target).catch(() => null);
      if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
        throw new Error("Observability run " + name + " is missing a regular required file: " + file);
      }
    }

    let manifest;
    try {
      manifest = JSON.parse(await readFile(path.join(run, "manifest.json"), "utf8"));
    } catch {
      throw new Error("Observability run " + name + " has an invalid manifest.");
    }
    const activeRun = allowActiveRunId !== undefined && manifest.runId === allowActiveRunId;
    if (activeRun) activeRunFound = true;
    if (!activeRun && (!Array.isArray(manifest.storageErrors) || manifest.storageErrors.length)) {
      throw new Error("Observability run " + name + " reports storage errors or has no storageErrors inventory.");
    }
    if (!activeRun && (!Number.isInteger(manifest.eventCount) || manifest.eventCount < 1)) {
      throw new Error("Observability run " + name + " has no valid eventCount.");
    }
    if (activeRun && manifest.status !== "running") {
      throw new Error("Allowed active observability run " + name + " is not running.");
    }

    const lines = (await readFile(path.join(run, "events.jsonl"), "utf8")).split("\n").filter(Boolean);
    if (!activeRun && lines.length !== manifest.eventCount) {
      throw new Error("Observability run " + name + " event stream is incomplete.");
    }
    const events = [];
    for (const [index, line] of lines.entries()) {
      try {
        events.push(JSON.parse(line));
      } catch {
        throw new Error("Observability run " + name + " has invalid event JSON on line " + (index + 1) + ".");
      }
    }
    if (!activeRun) {
      if (!["success", "failure", "cancelled"].includes(manifest.status)) {
        throw new Error("Observability run " + name + " has no valid final status.");
      }
      const terminalEvents = events.filter(event =>
        event.type === "command.completed" || event.type === "command.failed"
      );
      const expectedTerminalType = manifest.status === "success" ? "command.completed" : "command.failed";
      if (terminalEvents.length !== 1 ||
          terminalEvents[0].type !== expectedTerminalType ||
          terminalEvents[0].data?.status !== manifest.status) {
        throw new Error("Observability run " + name + " terminal event does not match its final manifest.");
      }
    }
  }
  if (!activeRunFound) throw new Error("The requested active observability run was not found.");

  const files = await listRegularFiles(directory);
  if (!files.length) throw new Error("Diagnostics directory is empty.");
  const hash = createHash("sha256");
  for (const name of files) {
    hash.update(name + "\0");
    hash.update(await readFile(path.join(directory, name)));
  }
  return { digest: hash.digest("hex"), fileCount: files.length, runCount: runs.length, files };
}

/** Compare a downloaded diagnostics inventory with its pre-upload report. */
export function assertDiagnosticsMatch(actual, expected) {
  if (!actual || !expected ||
      actual.digest !== expected.digest ||
      actual.fileCount !== expected.fileCount ||
      actual.runCount !== expected.runCount) {
    throw new Error("Downloaded artifact content differs from verified pre-upload diagnostics.");
  }
  return true;
}
