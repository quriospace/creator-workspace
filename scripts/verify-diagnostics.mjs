import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function listRegularFiles(directory, prefix = "") {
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

export async function verifyDiagnostics(directory) {
  const rootStat = await lstat(directory);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error("Diagnostics root must be a regular directory.");
  const runsDirectory = path.join(directory, "runs");
  const runsStat = await lstat(runsDirectory).catch(() => null);
  if (!runsStat || runsStat.isSymbolicLink() || !runsStat.isDirectory()) throw new Error("The CLI did not create a regular runs directory.");
  const runs = (await readdir(runsDirectory, { withFileTypes: true })).filter(x => x.isDirectory() && !x.isSymbolicLink()).map(x => x.name).sort();
  if (!runs.length) throw new Error("No CLI observability run was created.");
  for (const name of runs) {
    const run = path.join(runsDirectory, name);
    for (const file of ["manifest.json", "events.jsonl", "command/stdout.log", "command/stderr.log"]) {
      const stat = await lstat(path.join(run, file)).catch(() => null);
      if (!stat || stat.isSymbolicLink() || !stat.isFile()) throw new Error("Observability run " + name + " is missing a regular required file: " + file);
    }
    let manifest;
    try { manifest = JSON.parse(await readFile(path.join(run, "manifest.json"), "utf8")); }
    catch { throw new Error("Observability run " + name + " has an invalid manifest."); }
    if (!Array.isArray(manifest.storageErrors) || manifest.storageErrors.length) throw new Error("Observability run " + name + " reports storage errors or has no storageErrors inventory.");
    if (!Number.isInteger(manifest.eventCount) || manifest.eventCount < 1) throw new Error("Observability run " + name + " has no valid eventCount.");
    const lines = (await readFile(path.join(run, "events.jsonl"), "utf8")).split("\n").filter(Boolean);
    if (lines.length !== manifest.eventCount) throw new Error("Observability run " + name + " event stream is incomplete.");
    for (const [index, line] of lines.entries()) {
      try { JSON.parse(line); } catch { throw new Error("Observability run " + name + " has invalid event JSON on line " + (index + 1) + "."); }
    }
  }
  const files = await listRegularFiles(directory);
  if (!files.length) throw new Error("Diagnostics directory is empty.");
  const hash = createHash("sha256");
  for (const name of files) { hash.update(name + "\0"); hash.update(await readFile(path.join(directory, name))); }
  return { digest: hash.digest("hex"), fileCount: files.length, runCount: runs.length, files };
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!["--directory", "--report", "--compare"].includes(key)) throw new Error("Unknown option: " + key);
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error(key + " requires a value.");
    options[key.slice(2)] = value;
  }
  if (!options.directory) throw new Error("--directory is required.");
  return options;
}

export async function runVerification(options) {
  const current = await verifyDiagnostics(options.directory);
  if (options.compare) {
    const expected = JSON.parse(await readFile(options.compare, "utf8"));
    if (current.digest !== expected.digest || current.fileCount !== expected.fileCount || current.runCount !== expected.runCount) {
      throw new Error("Downloaded artifact content differs from verified pre-upload diagnostics.");
    }
  }
  if (options.report) {
    await mkdir(path.dirname(path.resolve(options.report)), { recursive: true });
    await writeFile(options.report, JSON.stringify(current, null, 2) + "\n");
  }
  if (process.env.GITHUB_OUTPUT) {
    await writeFile(process.env.GITHUB_OUTPUT, ["digest=" + current.digest, "file_count=" + current.fileCount, "run_count=" + current.runCount].join("\n") + "\n", { flag: "a" });
  }
  return current;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await runVerification(parseArgs(process.argv.slice(2)));
    process.stdout.write("Verified " + result.runCount + " run(s), " + result.fileCount + " file(s), SHA-256 " + result.digest + "\n");
  } catch (error) { process.stderr.write("[cw] " + (error?.message || String(error)) + "\n"); process.exitCode = 1; }
}
