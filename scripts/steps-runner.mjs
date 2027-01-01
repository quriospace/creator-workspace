import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SENSITIVE_NAME = /(secret|token|password|credential|private.?key|service.?role.?key|database.?url|api.?key)/i;

function relative(root, value) {
  return path.relative(root, value).split(path.sep).join("/");
}

function safeOutputDirectory(value) {
  if (typeof value !== "string" || !value.trim() || path.isAbsolute(value) || path.win32.isAbsolute(value)) {
    throw new Error("Output directory must be a non-empty workspace-relative path.");
  }
  const segments = value.replaceAll("\\", "/").split("/");
  if (segments.some(segment => !segment || segment === "." || segment === "..")) {
    throw new Error("Output directory contains an unsafe path segment.");
  }
  return segments.join("/");
}

async function ensureWorkspaceDirectory(root, relativePath) {
  let current = root;
  for (const segment of relativePath.split("/")) {
    current = path.join(current, segment);
    try {
      await mkdir(current, { mode: 0o700 });
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
    const stat = await lstat(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error("Workspace output directories must not contain symbolic links or non-directory entries.");
    }
  }
  return current;
}

function redact(value, environment) {
  let result = String(value ?? "");
  const secrets = Object.entries(environment || {})
    .filter(([name, secret]) => SENSITIVE_NAME.test(name) && typeof secret === "string" && secret.length >= 8)
    .map(([, secret]) => secret)
    .sort((a, b) => b.length - a.length);
  for (const secret of secrets) result = result.split(secret).join("[redacted]");
  return result
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [redacted]")
    .replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[redacted]@")
    .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[redacted]@");
}


export function parseShortcutOptions(argv, { allowDryRun = false, requireApp = false } = {}) {
  const options = { outputDirectory: process.env.CW_OUTPUT_DIR || ".output", envFile: undefined, envFileIfPresent: undefined, app: undefined, dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--dry-run" && allowDryRun) { options.dryRun = true; continue; }
    if (["--output-dir", "--env-file", "--env-file-if-present", "--app"].includes(argument)) {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error(argument + " requires a value.");
      const key = { "--output-dir": "outputDirectory", "--env-file": "envFile", "--env-file-if-present": "envFileIfPresent", "--app": "app" }[argument];
      options[key] = value;
      index += 1; continue;
    }
    throw new Error("Unknown shortcut option: " + argument);
  }
  if (options.envFile && options.envFileIfPresent) throw new Error("Use either --env-file or --env-file-if-present, not both.");
  if (requireApp && !options.app) throw new Error("Deployment shortcut requires an explicit --app option.");
  return options;
}

export function createTestEnvironment(environment = process.env) {
  const names = ["PATH", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "TMPDIR", "CI", "GITHUB_ACTIONS"];
  const safe = Object.fromEntries(names
    .filter(name => typeof environment[name] === "string")
    .map(name => [name, environment[name]]));
  safe.NODE_ENV = "test";
  return safe;
}

export function resolveSourceCommit(environment = process.env, workspaceRoot = ROOT, execute = spawnSync) {
  if (environment.SOURCE_COMMIT) return environment.SOURCE_COMMIT;
  if (environment.GITHUB_SHA) return environment.GITHUB_SHA;
  const result = execute("git", ["rev-parse", "HEAD"], {
    cwd: workspaceRoot,
    encoding: "utf8"
  });
  if (result.error || result.status !== 0 || !result.stdout?.trim()) {
    throw new Error("Could not resolve the source revision for the Preview operation.");
  }
  return result.stdout.trim();
}

async function directoryNames(directory) {
  try {
    const stat = await lstat(directory);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error("CLI observability output must not contain symbolic links or non-directory entries.");
    }
    return (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && !entry.isSymbolicLink())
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

async function readFailureMessages(runDirectory) {
  try {
    const content = await readFile(path.join(runDirectory, "events.jsonl"), "utf8");
    const events = content.split(/\r?\n/).filter(Boolean).map(line => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(event => event && event.type?.endsWith(".failed"));
    const details = events.filter(event => event.type !== "command.failed");
    const selected = details.length ? details : events;
    return [...new Set(selected
      .map(event => event.data?.message || event.data?.diagnostic)
      .filter(message => typeof message === "string" && message.trim()))];
  } catch {
    return [];
  }
}

export async function inspectObservabilityRun(runDirectory, workspaceRoot = ROOT) {
  const directoryStat = await lstat(runDirectory);
  if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) {
    throw new Error("CLI observability runs must be regular workspace directories.");
  }
  let manifest = null;
  try {
    const manifestPath = path.join(runDirectory, "manifest.json");
    const manifestStat = await lstat(manifestPath);
    if (!manifestStat.isSymbolicLink() && manifestStat.isFile()) {
      manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    }
  } catch {}
  const files = await listFiles(runDirectory);
  const shown = [];
  const add = (file, purpose) => {
    if (files.includes(file)) shown.push({ path: relative(workspaceRoot, path.join(runDirectory, file)), purpose });
  };
  add("manifest.json", "overall status, duration and operation inventory");
  add("command/result.json", "structured command result and top-level diagnostics");
  add("command/stdout.log", "redacted command stdout");
  add("command/stderr.log", "redacted command stderr");
  add("events.jsonl", "chronological command and platform event stream");
  const failureMessages = await readFailureMessages(runDirectory);
  return { manifest, files: shown, failureMessages };
}

async function executeStep({ step, index, root, outputRoot, wrapperDirectory, environment, execute }) {
  const runsDirectory = path.join(outputRoot, "runs");
  const previousRuns = new Set(await directoryNames(runsDirectory));
  const startedAt = new Date().toISOString();
  const stepEnvironment = step.environment || environment;
  const result = await execute(step.command, step.args || [], {
    cwd: root,
    env: stepEnvironment,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    shell: Boolean(step.shell)
  });
  const currentRuns = await directoryNames(runsDirectory);
  const newRunDirectories = currentRuns
    .filter(name => !previousRuns.has(name))
    .sort()
    .map(name => path.join(runsDirectory, name));
  const inspectedRuns = [];
  for (const directory of newRunDirectories) {
    inspectedRuns.push({
      path: relative(root, directory),
      ...(await inspectObservabilityRun(directory, root))
    });
  }

  const stdout = redact(result.stdout || "", stepEnvironment);
  const stderr = redact(result.stderr || "", stepEnvironment);
  const logDirectory = path.join(wrapperDirectory, "steps");
  await ensureWorkspaceDirectory(root, relative(root, logDirectory));
  let stdoutPath = null;
  let stderrPath = null;
  if (!step.observability) {
    const stdoutFile = path.join(logDirectory, index + ".stdout.log");
    const stderrFile = path.join(logDirectory, index + ".stderr.log");
    await writeFile(stdoutFile, stdout, { mode: 0o600 });
    await writeFile(stderrFile, stderr, { mode: 0o600 });
    stdoutPath = relative(root, stdoutFile);
    stderrPath = relative(root, stderrFile);
  } else if (inspectedRuns.length) {
    const latest = inspectedRuns.at(-1);
    if (latest.files.some(file => file.path === latest.path + "/command/stdout.log")) {
      stdoutPath = latest.path + "/command/stdout.log";
    }
    if (latest.files.some(file => file.path === latest.path + "/command/stderr.log")) {
      stderrPath = latest.path + "/command/stderr.log";
    }
  }

  const diagnostic = result.error
    ? redact(result.error.code ? result.error.code + ": " + result.error.message : result.error.message, stepEnvironment)
    : result.signal
      ? "Process was terminated by " + result.signal + "."
      : result.status !== 0
        ? "Process exited with status " + result.status + "."
        : null;
  let failureTail = null;
  if (diagnostic) {
    if (step.observability) {
      const operationFailures = inspectedRuns.flatMap(run =>
        (run.failureMessages || []).map(message => redact(message, stepEnvironment)));
      if (operationFailures.length) {
        failureTail = tail(operationFailures.join("\n"));
      } else {
        for (const run of [...inspectedRuns].reverse()) {
          for (const file of ["command/stderr.log", "command/stdout.log"]) {
            try {
              const content = await readFile(path.join(root, run.path, file), "utf8");
              if (tail(content)) { failureTail = tail(content); break; }
            } catch {}
          }
          if (failureTail) break;
        }
      }
    } else {
      failureTail = tail(stderr) || tail(stdout);
    }
  }

  return {
    id: step.id || null,
    category: step.category || "general",
    kind: step.kind || "check",
    label: step.label,
    command: [path.basename(step.command), ...(step.args || [])],
    status: diagnostic ? "failed" : "passed",
    exitCode: result.status ?? null,
    signal: result.signal || null,
    diagnostic,
    failureTail,
    startedAt,
    completedAt: new Date().toISOString(),
    stdout: stdoutPath,
    stderr: stderrPath,
    observabilityRuns: inspectedRuns.map(run => ({
      path: run.path,
      status: run.manifest?.status || "unknown",
      command: run.manifest?.command || null,
      files: run.files,
      failureMessages: run.failureMessages
    }))
  };
}

export async function runSteps({
  name,
  steps,
  continueOnError = false,
  outputDirectory = process.env.CW_OUTPUT_DIR || ".output",
  environment = process.env,
  workspaceRoot = ROOT,
  execute = spawnSync,
  write = (stream, value) => stream.write(value),
  stdout = process.stdout,
  stderr = process.stderr
}) {
  const selectedOutput = safeOutputDirectory(outputDirectory);
  const outputRoot = path.resolve(workspaceRoot, selectedOutput);
  const runId = new Date().toISOString().replace(/[:.]/g, "-") + "-" + randomUUID().slice(0, 8);
  const wrapperRelative = selectedOutput + "/workspace-runs/" + name + "-" + runId;
  const wrapperDirectory = await ensureWorkspaceDirectory(workspaceRoot, wrapperRelative);
  const records = [];
  let failure = null;

  for (const [index, step] of steps.entries()) {
    if (step.skipReason) {
      const status = step.skipStatus || "skipped";
      if (!["blocked", "skipped"].includes(status)) throw new Error("Skipped step status must be blocked or skipped.");
      records.push({
        id: step.id || null,
        category: step.category || "general",
        kind: step.kind || "check",
        label: step.label,
        status,
        reason: step.skipReason,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        stdout: null,
        stderr: null,
        observabilityRuns: []
      });
      write(stdout, "[" + status.toUpperCase() + "] " + step.label + " — " + step.skipReason + "\n");
      continue;
    }
    write(stdout, "[RUN] " + step.label + "\n");
    const record = await executeStep({
      step,
      index: String(index + 1).padStart(2, "0"),
      root: workspaceRoot,
      outputRoot,
      wrapperDirectory,
      environment,
      execute
    });
    records.push(record);
    if (record.status === "failed") {
      failure = record;
      if (!continueOnError) break;
    }
  }

  const observabilityPaths = [...new Set(records.flatMap(record => record.observabilityRuns.map(run => run.path)))];
  const blocked = records.some(record => record.status === "blocked");
  const summary = {
    name,
    status: failure ? "failure" : blocked ? "blocked" : "success",
    counts: {
      passed: records.filter(record => record.status === "passed").length,
      failed: records.filter(record => record.status === "failed").length,
      blocked: records.filter(record => record.status === "blocked").length,
      skipped: records.filter(record => record.status === "skipped").length
    },
    startedAt: records[0]?.startedAt || new Date().toISOString(),
    completedAt: new Date().toISOString(),
    outputDirectory: selectedOutput,
    steps: records,
    observabilityRuns: observabilityPaths
  };
  const summaryFile = path.join(wrapperDirectory, "summary.json");
  await writeFile(summaryFile, JSON.stringify(summary, null, 2) + "\n", { mode: 0o600 });

  write(stdout, "\n" + name + ": " + summary.status.toUpperCase() + "\n");
  write(stdout, "Run summary: " + relative(workspaceRoot, summaryFile) + "\n");
  for (const record of records) {
    const marker = record.status === "passed" ? "PASS" :
      record.status === "failed" ? "FAIL" :
      record.status === "blocked" ? "BLOCKED" : "SKIP";
    write(stdout, marker + " " + record.label + "\n");
    if (record.reason) write(stdout, "  reason: " + record.reason + "\n");
    if (record.stdout) write(stdout, "  stdout: " + record.stdout + "\n");
    if (record.stderr) write(stdout, "  stderr: " + record.stderr + "\n");
    if (record.diagnostic) {
      write(stderr, "  diagnostic: " + record.diagnostic.split("\n")[0] + "\n");
      if (record.failureTail) write(stderr, "  last output:\n" + record.failureTail + "\n");
    }
    for (const run of record.observabilityRuns) {
      write(stdout, "\nObservability run: " + run.path + " (" + run.status + (run.command ? ", " + run.command : "") + ")\n");
      for (const file of run.files) write(stdout, "  " + file.path + "\n");
    }
  }

  if (failure && !continueOnError) {
    write(stderr, "\n" + name + " stopped after the first failed step. Share " +
      relative(workspaceRoot, summaryFile) + " and its referenced logs for diagnosis.\n");
  } else if (summary.status === "blocked") {
    write(stderr, "\n" + name + " is incomplete because one or more required checks were blocked. Share " +
      relative(workspaceRoot, summaryFile) + " and resolve the listed prerequisites.\n");
  } else if (failure) {
    write(stderr, "\n" + name + " completed with failures. Share " +
      relative(workspaceRoot, summaryFile) + " and its referenced logs for diagnosis.\n");
  } else {
    write(stdout, "\nAll requested steps completed. Share " +
      relative(workspaceRoot, summaryFile) + " if further inspection is needed.\n");
  }
  return { success: summary.status === "success", summary, summaryFile };
}

export function isDirectExecution(moduleUrl, argv = process.argv) {
  return Boolean(argv[1]) && path.resolve(argv[1]) === fileURLToPath(moduleUrl);
}
