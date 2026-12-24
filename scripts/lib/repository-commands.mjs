import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CLI = path.join(ROOT, "packages/platform/cli/bin/cw.mjs");
const SENSITIVE_NAME = /(secret|token|password|credential|private.?key|service.?role.?key|database.?url|api.?key)/i;

function relative(value) {
  return path.relative(ROOT, value).split(path.sep).join("/");
}

function outputPath(value) {
  if (typeof value !== "string" || !value.trim() || path.isAbsolute(value) || path.win32.isAbsolute(value)) {
    throw new Error("Output directory must be a non-empty repository-relative path.");
  }
  const segments = value.replaceAll("\\", "/").split("/");
  if (segments.some(segment => !segment || segment === "." || segment === "..")) {
    throw new Error("Output directory contains an unsafe path segment.");
  }
  const resolved = path.resolve(ROOT, ...segments);
  const relativePath = path.relative(ROOT, resolved);
  if (!relativePath || relativePath === ".." || relativePath.startsWith(".." + path.sep)) {
    throw new Error("Output directory must be inside the repository.");
  }
  return relativePath.split(path.sep).join("/");
}

async function ensureRepositoryDirectory(relativePath) {
  let current = ROOT;
  for (const segment of relativePath.replaceAll("\\", "/").split("/")) {
    current = path.join(current, segment);
    try {
      await mkdir(current, { mode: 0o700 });
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
    const stat = await lstat(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error("Repository output directories must not contain symbolic links or non-directory entries.");
    }
  }
  return current;
}

function redact(value, environment) {
  let result = String(value);
  const secrets = Object.entries(environment)
    .filter(([name, secret]) => SENSITIVE_NAME.test(name) && typeof secret === "string" && secret.length >= 8)
    .map(([, secret]) => secret)
    .sort((a, b) => b.length - a.length);
  for (const secret of secrets) result = result.split(secret).join("[redacted]");
  return result
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [redacted]")
    .replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[redacted]@")
    .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[redacted]@");
}

function testEnvironment(environment) {
  const names = ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS"];
  const safe = Object.fromEntries(names.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
  safe.NODE_ENV = "test";
  return safe;
}

async function directoryNames(directory) {
  try {
    return (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name);
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

async function listFiles(directory, prefix = "") {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix ? prefix + "/" + entry.name : entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(path.join(directory, entry.name), name));
    else if (entry.isFile()) files.push(name);
  }
  return files.sort();
}

function tail(value, count = 16) {
  return String(value || "").trim().split(/\r?\n/).slice(-count).join("\n");
}

async function executeStep({
  label,
  command,
  args,
  environment,
  redactionEnvironment = environment,
  outputRoot,
  wrapperDirectory,
  index
}) {
  const runsDirectory = path.join(outputRoot, "runs");
  const previousRuns = new Set(await directoryNames(runsDirectory));
  process.stdout.write("[RUN] " + label + "\n");
  const startedAt = new Date().toISOString();
  const result = spawnSync(command, args, {
    cwd: ROOT,
    env: environment,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024
  });
  const stdout = redact(result.stdout || "", redactionEnvironment);
  const stderr = redact(result.stderr || "", redactionEnvironment);
  const stdoutFile = path.join(wrapperDirectory, "steps", index + ".stdout.log");
  const stderrFile = path.join(wrapperDirectory, "steps", index + ".stderr.log");
  await ensureRepositoryDirectory(relative(path.dirname(stdoutFile)));
  await writeFile(stdoutFile, stdout, { mode: 0o600 });
  await writeFile(stderrFile, stderr, { mode: 0o600 });

  const currentRuns = await directoryNames(runsDirectory);
  const observabilityRuns = currentRuns
    .filter(name => !previousRuns.has(name))
    .sort()
    .map(name => path.join(runsDirectory, name));
  const failure = result.error
    ? result.error.message
    : result.signal
      ? "Process was terminated by " + result.signal + "."
      : result.status !== 0
        ? "Process exited with status " + result.status + "."
        : null;
  const record = {
    label,
    command: [path.basename(command), ...args.map(argument => argument === CLI ? relative(argument) : argument)],
    status: failure ? "failed" : "passed",
    exitCode: result.status,
    signal: result.signal || null,
    diagnostic: failure,
    failureTail: failure ? tail(stderr) || tail(stdout) : null,
    startedAt,
    completedAt: new Date().toISOString(),
    stdout: relative(stdoutFile),
    stderr: relative(stderrFile),
    observabilityRuns: observabilityRuns.map(relative)
  };

  if (failure) {
    const detail = tail(stderr) || tail(stdout);
    throw Object.assign(new Error(label + ": " + failure + (detail ? "\n" + detail : "")), { step: record });
  }
  return record;
}

async function reportObservabilityRun(runDirectory) {
  const manifestPath = path.join(runDirectory, "manifest.json");
  let manifest = null;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {}
  const files = await listFiles(runDirectory);
  const shown = [];
  const add = (file, purpose) => {
    if (files.includes(file)) shown.push({ path: relative(path.join(runDirectory, file)), purpose });
  };
  add("manifest.json", "overall status, duration and operation inventory");
  add("command/result.json", "structured command result and top-level diagnostics");
  add("command/stdout.log", "captured command-level stdout");
  add("command/stderr.log", "captured command-level stderr");
  add("events.jsonl", "chronological command and platform event stream");
  for (const file of files.filter(value => value.startsWith("operations/"))) {
    if (file.endsWith("/result.json")) add(file, "operation status, result data and diagnostics");
    else if (file.endsWith("/stderr.log")) add(file, "captured operation stderr");
    else if (file.endsWith("/stdout.log")) add(file, "captured operation stdout");
    else if (file.endsWith("/events.jsonl")) add(file, "operation lifecycle and output events");
  }
  return { manifest, files: shown };
}

async function runProjectCommand({ name, steps, outputDirectory = ".output", environment = process.env }) {
  const selectedOutput = outputPath(outputDirectory);
  const outputRoot = path.resolve(ROOT, selectedOutput);
  const runId = new Date().toISOString().replace(/[:.]/g, "-") + "-" + randomUUID().slice(0, 8);
  const wrapperDirectory = await ensureRepositoryDirectory(
    path.join(selectedOutput, "repository-runs", name + "-" + runId)
  );
  const records = [];
  let failure = null;

  for (const [index, step] of steps.entries()) {
    try {
      records.push(await executeStep({
        ...step,
        outputRoot,
        wrapperDirectory,
        index: String(index + 1).padStart(2, "0")
      }));
    } catch (error) {
      if (error.step) records.push(error.step);
      failure = error;
      break;
    }
  }

  const observabilityPaths = [...new Set(records.flatMap(record => record.observabilityRuns))];
  const summary = {
    name,
    status: failure ? "failure" : "success",
    startedAt: records[0]?.startedAt || new Date().toISOString(),
    completedAt: new Date().toISOString(),
    outputDirectory: selectedOutput,
    steps: records,
    observabilityRuns: observabilityPaths
  };
  const summaryFile = path.join(wrapperDirectory, "summary.json");
  await writeFile(summaryFile, JSON.stringify(summary, null, 2) + "\n", { mode: 0o600 });

  process.stdout.write("\n" + name + ": " + summary.status.toUpperCase() + "\n");
  process.stdout.write("Run summary: " + relative(summaryFile) + "\n");
  for (const record of records) {
    process.stdout.write((record.status === "passed" ? "PASS " : "FAIL ") + record.label + "\n");
    process.stdout.write("  stdout: " + record.stdout + "\n");
    process.stdout.write("  stderr: " + record.stderr + "\n");
    if (record.diagnostic) {
      process.stderr.write("  diagnostic: " + record.diagnostic.split("\n")[0] + "\n");
      if (record.failureTail) process.stderr.write("  last output:\n" + record.failureTail + "\n");
    }
  }

  for (const runPath of observabilityPaths) {
    const inspected = await reportObservabilityRun(path.resolve(ROOT, runPath));
    process.stdout.write("\nObservability run: " + runPath);
    if (inspected.manifest) {
      process.stdout.write(" (" + inspected.manifest.status + ", " + inspected.manifest.command + ")");
    }
    process.stdout.write("\n");
    for (const file of inspected.files) {
      process.stdout.write("  " + file.path + " — " + file.purpose + "\n");
    }
  }

  if (failure) {
    process.stderr.write("\n" + name + " stopped after the first failed step. Share " + relative(summaryFile) + " and the referenced logs with the ChatGPT session.\n");
    return { success: false, summary };
  }
  process.stdout.write("\nAll requested steps completed. Share " + relative(summaryFile) + " if further inspection is needed.\n");
  return { success: true, summary };
}

export function parseProjectCommandArguments(argv, { allowEnvironmentFile = false } = {}) {
  const options = {
    envFile: undefined,
    outputDirectory: process.env.CW_OUTPUT_DIR
  };
  const seen = new Set();
  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    if (!["--env-file", "--output-dir"].includes(option) || (option === "--env-file" && !allowEnvironmentFile)) {
      throw new Error("Unsupported option: " + option);
    }
    if (seen.has(option) && option !== "--env-file") throw new Error("Option may be specified only once: " + option);
    seen.add(option);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error("Option requires a value: " + option);
    if (option === "--env-file") options.envFile = value;
    else options.outputDirectory = value;
    index += 1;
  }
  return options;
}

export async function validateRepository({ envFile = ".env", outputDirectory, environment = process.env } = {}) {
  const loadedEnvironment = await loadProjectEnvironment(envFile, environment);
  const selectedOutput = outputDirectory || loadedEnvironment.CW_OUTPUT_DIR || ".output";
  const safeEnvironment = testEnvironment(environment);
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const steps = [
    {
      label: "Run repository-owned GitHub and integration tests",
      command: npm,
      args: ["run", "test:repo"],
      environment: safeEnvironment
    },
    {
      label: "Validate all declared packages",
      command: process.execPath,
      args: [
        CLI,
        "validate",
        "packages",
        "--all-packages",
        ...(envFile ? ["--env-file", envFile] : []),
        "--output-dir",
        selectedOutput
      ],
      environment: safeEnvironment,
      redactionEnvironment: loadedEnvironment
    }
  ];
  return runProjectCommand({ name: "validate-repository", steps, outputDirectory: selectedOutput, environment: loadedEnvironment });
}

async function loadProjectEnvironment(envFile, environment) {
  const selectedFile = path.resolve(ROOT, envFile);
  const stat = await lstat(selectedFile).catch(error => {
    if (error?.code === "ENOENT") return null;
    throw error;
  });
  if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error("Environment file must exist as a regular, non-symlink file: " + selectedFile);
  }
  return Object.freeze({ ...parseEnv(await readFile(selectedFile, "utf8")), ...environment });
}

export async function deployApplicationPreview({
  application,
  envFile = ".env",
  outputDirectory,
  environment = process.env
} = {}) {
  if (!["idea-garden", "identity-hub"].includes(application)) {
    throw new Error("Unsupported application command: " + application);
  }
  if (environment.CW_EXECUTION_PROFILE === "production") {
    throw new Error("Application commands are Preview-only and refuse a Production execution profile.");
  }
  const selectedEnvironmentFile = path.resolve(ROOT, envFile);
  const environmentStat = await lstat(selectedEnvironmentFile).catch(error => {
    if (error?.code === "ENOENT") return null;
    throw error;
  });
  if (!environmentStat || environmentStat.isSymbolicLink() || !environmentStat.isFile()) {
    throw new Error("Environment file must exist as a regular, non-symlink file: " + selectedEnvironmentFile);
  }
  const loadedEnvironment = await loadProjectEnvironment(envFile, environment);
  const selectedOutput = outputDirectory || loadedEnvironment.CW_OUTPUT_DIR || ".output";
  if (loadedEnvironment.CW_EXECUTION_PROFILE === "production") {
    throw new Error("Application commands are Preview-only and refuse a Production execution profile.");
  }

  let sourceCommit = loadedEnvironment.SOURCE_COMMIT;
  if (!sourceCommit) {
    const revision = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" });
    if (revision.error || revision.status !== 0 || !revision.stdout.trim()) {
      throw new Error("Could not resolve the source revision for Preview deployment.");
    }
    sourceCommit = revision.stdout.trim();
  }

  const commandEnvironment = {
    ...loadedEnvironment,
    CW_EXECUTION_PROFILE: "preview",
    SOURCE_COMMIT: sourceCommit,
    CW_OUTPUT_DIR: selectedOutput
  };
  const steps = [{
    label: "Deploy and live-verify " + application + " Preview",
    command: process.execPath,
    args: [
      CLI,
      "workflow",
      "deploy",
      "--app",
      application,
      "--profile",
      "preview",
      "--env-file",
      envFile,
      "--output-dir",
      selectedOutput
    ],
    environment: commandEnvironment
  }];
  return runProjectCommand({ name: "deploy-" + application, steps, outputDirectory: selectedOutput, environment: commandEnvironment });
}
