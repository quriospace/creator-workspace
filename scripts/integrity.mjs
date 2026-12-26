import { readFile, readdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createTestEnvironment, isDirectExecution, runSteps } from "./runner.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = "node_modules/@creator-workspace/platform-cli/bin/cw.mjs";
const ENV_FILE = ".env.preview";

function npmExecutable(platform) {
  return platform === "win32" ? "npm.cmd" : "npm";
}

async function readEnvironmentKeys(root, environment) {
  const keys = new Set(Object.keys(environment));
  let envFilePresent = false;
  try {
    const source = await readFile(path.join(root, ENV_FILE), "utf8");
    envFilePresent = true;
    for (const line of source.split(/\r?\n/)) {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
      if (match) keys.add(match[1]);
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  return { keys, envFilePresent };
}

async function discoverApplications(root, rootManifest) {
  const roots = rootManifest.creatorWorkspace?.applications?.roots || ["packages/apps", "apps"];
  const applications = [];
  for (const relativeRoot of roots) {
    const directory = path.resolve(root, relativeRoot);
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch (error) {
      if (error?.code === "ENOENT") continue;
      throw error;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const manifestPath = path.join(directory, entry.name, "package.json");
      let manifest;
      try { manifest = JSON.parse(await readFile(manifestPath, "utf8")); }
      catch (error) {
        if (error?.code === "ENOENT") continue;
        throw new Error("Unable to read application manifest " + path.relative(root, manifestPath) + ": " + error.message);
      }
      const contract = manifest.creatorWorkspaceApp;
      if (contract?.contractVersion === 2 && typeof contract.id === "string") {
        applications.push({ id: contract.id, contract });
      }
    }
  }
  return applications.sort((a, b) => a.id.localeCompare(b.id));
}

function validateChecks(checks) {
  if (!Array.isArray(checks)) throw new TypeError("Integrity checks must be an array.");
  const ids = new Set();
  return checks.map(check => {
    if (!check || typeof check !== "object") throw new TypeError("Each integrity check must be an object.");
    if (typeof check.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(check.id)) {
      throw new TypeError("Each integrity check requires a stable kebab-case id.");
    }
    if (ids.has(check.id)) throw new Error("Duplicate integrity check id: " + check.id);
    ids.add(check.id);
    if (typeof check.label !== "string" || !check.label.trim()) throw new TypeError("Integrity check " + check.id + " requires a label.");
    if (typeof check.command !== "string" || !check.command.trim()) throw new TypeError("Integrity check " + check.id + " requires a command.");
    if (check.args !== undefined && (!Array.isArray(check.args) || check.args.some(value => typeof value !== "string"))) {
      throw new TypeError("Integrity check " + check.id + " args must be an array of strings.");
    }
    if (check.skipStatus !== undefined && !["blocked", "skipped"].includes(check.skipStatus)) {
      throw new TypeError("Integrity check " + check.id + " skipStatus must be blocked or skipped.");
    }
    return Object.freeze({ category: "general", kind: "check", ...check, args: Object.freeze([...(check.args || [])]) });
  });
}

/**
 * Plugins export either checks or a default array of check descriptors.
 * Plugin paths are explicit and must stay inside the repository root.
 */
export async function loadIntegrityPlugins(pluginPaths, workspaceRoot = ROOT) {
  const checks = [];
  const canonicalRoot = await realpath(workspaceRoot);
  for (const pluginPath of pluginPaths) {
    const absolute = path.resolve(workspaceRoot, pluginPath);
    const lexicalRelative = path.relative(workspaceRoot, absolute);
    if (lexicalRelative === ".." || lexicalRelative.startsWith(".." + path.sep) || path.isAbsolute(lexicalRelative)) {
      throw new Error("Integrity plugin must be inside the repository: " + pluginPath);
    }
    const canonicalPlugin = await realpath(absolute);
    const canonicalRelative = path.relative(canonicalRoot, canonicalPlugin);
    if (canonicalRelative === ".." || canonicalRelative.startsWith(".." + path.sep) || path.isAbsolute(canonicalRelative)) {
      throw new Error("Integrity plugin must resolve inside the repository: " + pluginPath);
    }
    const module = await import(pathToFileURL(canonicalPlugin).href);
    const supplied = module.checks || module.default;
    if (!Array.isArray(supplied)) {
      throw new TypeError("Integrity plugin " + pluginPath + " must export a checks array or default array.");
    }
    checks.push(...supplied);
  }
  return checks;
}

export async function createIntegrityPlan({
  environment = process.env,
  workspaceRoot = ROOT,
  platform = process.platform,
  pluginChecks = []
} = {}) {
  const rootManifest = JSON.parse(await readFile(path.join(workspaceRoot, "package.json"), "utf8"));
  const applications = await discoverApplications(workspaceRoot, rootManifest);
  const { keys: environmentKeys, envFilePresent } = await readEnvironmentKeys(workspaceRoot, environment);
  const npm = npmExecutable(platform);
  const safeEnvironment = createTestEnvironment(environment);
  const cli = (label, args, id, category = "cw") => ({
    id, category, kind: "command", label, command: process.execPath,
    args: [CLI, ...args, "--output-dir", ".output"],
    environment: safeEnvironment
  });

  const checks = [
    {
      id: "npm-dependency-dry-run",
      category: "npm",
      kind: "dry-run",
      label: "Resolve the root npm workspace dependency graph (dry run)",
      command: npm,
      args: ["install", "--dry-run", "--ignore-scripts", "--no-audit", "--no-fund"],
      environment: safeEnvironment,
      shell: platform === "win32"
    },
    {
      id: "npm-root-tests",
      category: "npm",
      kind: "test",
      label: "Run root integration and architecture tests",
      command: npm,
      args: ["test"],
      environment: safeEnvironment,
      shell: platform === "win32"
    },
    {
      id: "npm-package-contract-tests",
      category: "npm",
      kind: "test",
      label: "Run the root package-contract test shortcut",
      command: npm,
      args: ["run", "test:package-contracts"],
      environment: safeEnvironment,
      shell: platform === "win32"
    },
    {
      id: "npm-cw-entrypoint",
      category: "npm / cw integration",
      kind: "smoke",
      label: "Exercise the root npm-to-CW CLI entry point",
      command: npm,
      args: ["run", "cw", "--", "apps", "list", "--json"],
      environment: safeEnvironment,
      shell: platform === "win32"
    },
    cli("Validate all package declarations and contracts", ["validate", "packages", "--contracts-only"], "cw-package-contracts", "cw validation"),
    cli("Run every declared package validation group", ["validate", "packages", "--group", "all"], "cw-package-validation", "cw validation"),
    cli("Run local tests for every registered application", ["test", "--all"], "cw-application-tests", "cw application"),
    cli("Build every registered application", ["build", "--all"], "cw-application-builds", "cw application")
  ];

  for (const application of applications) {
    const preview = application.contract.deployment?.profiles?.preview;
    if (preview) {
      const required = [
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_ACCOUNT_ID",
        ...(preview.runtimeBindings?.variables || []).filter(name => name !== "SOURCE_COMMIT"),
        ...(preview.runtimeBindings?.secrets || [])
      ];
      const missing = [...new Set(required)].filter(name => !environmentKeys.has(name));
      const skipReason = !envFilePresent
        ? "The root .env.preview file is required by the existing npm dry-run shortcut."
        : missing.length
          ? "Preview dry-run is missing required configuration keys: " + missing.join(", ")
          : null;
      checks.push({
        id: "npm-preview-dry-run-" + application.id,
        category: "npm / cw dry run",
        kind: "dry-run",
        label: "Run the " + application.id + " Preview deployment dry run",
        command: npm,
        args: ["run", "deploy:" + application.id + ":dry-run"],
        environment,
        shell: platform === "win32",
        ...(skipReason ? { skipReason, skipStatus: "blocked" } : {})
      });
    }

    if (application.contract.migrations) {
      const hasDatabaseUrl = environmentKeys.has("DATA_DATABASE_URL");
      const args = [CLI, "workflow", "migrate", "plan", "--app", application.id, "--profile", "preview"];
      if (envFilePresent) args.push("--env-file", ENV_FILE);
      args.push("--output-dir", ".output");
      checks.push({
        id: "cw-migration-plan-" + application.id,
        category: "cw dry run",
        kind: "dry-run",
        label: "Inspect the " + application.id + " Preview migration plan (read-only)",
        command: process.execPath,
        args,
        environment,
        ...(!hasDatabaseUrl ? {
          skipReason: "Migration planning requires DATA_DATABASE_URL and a reachable Preview database.",
          skipStatus: "blocked"
        } : {})
      });
    }
  }

  return validateChecks([...checks, ...pluginChecks]);
}

export function renderIntegrityReport(summary) {
  const counts = summary.counts || {};
  const lines = [
    "# Creator Workspace integrity report",
    "",
    "**Result:** " + summary.status.toUpperCase(),
    "",
    "| Passed | Failed | Blocked | Skipped | Total |",
    "| ---: | ---: | ---: | ---: | ---: |",
    "| " + (counts.passed || 0) + " | " + (counts.failed || 0) + " | " + (counts.blocked || 0) + " | " + (counts.skipped || 0) + " | " + (summary.steps || []).length + " |",
    "",
    "| Status | Area | Check | Details |",
    "| --- | --- | --- | --- |"
  ];
  for (const step of summary.steps || []) {
    const status = step.status === "passed" ? "PASS" :
      step.status === "failed" ? "FAIL" :
      step.status === "blocked" ? "BLOCKED" : "SKIPPED";
    const details = (step.reason || step.diagnostic || (step.failureTail || "").split("\n").at(-1) || "Completed")
      .replaceAll("|", "\\|")
      .replaceAll("\n", " ");
    lines.push("| " + status + " | " + step.category + " | " + step.label.replaceAll("|", "\\|") + " | " + details + " |");
  }
  lines.push("", "Started: " + summary.startedAt, "Completed: " + summary.completedAt, "");
  lines.push("Machine-readable details: summary.json", "");
  return lines.join("\n");
}

function parseArguments(argv) {
  const options = { outputDirectory: ".output", plugins: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--plugin" || argument === "--output-dir") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error(argument + " requires a value.");
      if (argument === "--plugin") options.plugins.push(value);
      else options.outputDirectory = value;
      index += 1;
      continue;
    }
    if (argument === "--help") {
      process.stdout.write("Usage: npm run integrity [-- --output-dir .output] [--plugin ./path/to/checks.mjs]\n");
      process.exit(0);
    }
    throw new Error("Unknown integrity option: " + argument);
  }
  return options;
}

export async function runIntegrity({
  environment = process.env,
  workspaceRoot = ROOT,
  platform = process.platform,
  pluginPaths = [],
  pluginChecks = [],
  outputDirectory = ".output",
  execute,
  write,
  stdout,
  stderr
} = {}) {
  const loadedPlugins = [...pluginChecks, ...await loadIntegrityPlugins(pluginPaths, workspaceRoot)];
  const checks = await createIntegrityPlan({ environment, workspaceRoot, platform, pluginChecks: loadedPlugins });
  const result = await runSteps({
    name: "integrity",
    steps: checks,
    continueOnError: true,
    outputDirectory,
    environment,
    workspaceRoot,
    ...(execute ? { execute } : {}),
    ...(write ? { write } : {}),
    ...(stdout ? { stdout } : {}),
    ...(stderr ? { stderr } : {})
  });
  const reportFile = path.join(path.dirname(result.summaryFile), "integrity-report.md");
  await writeFile(reportFile, renderIntegrityReport(result.summary) + "\n", { mode: 0o600 });
  process.stdout.write("\nRendered integrity report: " + path.relative(workspaceRoot, reportFile).split(path.sep).join("/") + "\n");
  return { ...result, reportFile };
}

if (isDirectExecution(import.meta.url)) {
  try {
    const options = parseArguments(process.argv.slice(2));
    const result = await runIntegrity({ outputDirectory: options.outputDirectory, pluginPaths: options.plugins });
    if (!result.success) process.exitCode = 1;
  } catch (error) {
    process.stderr.write("Integrity runner failed: " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  }
}
