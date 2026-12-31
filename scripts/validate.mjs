import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, isDirectExecution, parseShortcutOptions, runSteps } from "./runner.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function npmExecutable(platform) {
  return platform === "win32" ? "npm.cmd" : "npm";
}

export function createValidationSteps(environment = process.env, {
  outputDirectory = process.env.CW_OUTPUT_DIR || ".output",
  platform = process.platform
} = {}) {
  const safeEnvironment = { ...createTestEnvironment(environment), CW_OUTPUT_DIR: outputDirectory };
  const validationEnvironment = { ...safeEnvironment, CW_SKIP_DEFAULT_ENV_FILE: "1" };
  const npm = npmExecutable(platform);
  return [
    {
      id: "root-tests",
      category: "workspace",
      kind: "test",
      label: "Run root integration and architecture tests",
      command: npm,
      args: ["test"],
      environment: safeEnvironment,
      shell: platform === "win32"
    },
    {
      id: "workspace-validation",
      category: "workspace",
      kind: "validation",
      label: "Validate all registered workspaces, packages and applications",
      command: npm,
      args: ["run", "cw", "--", "validate", "workspaces", "--output-dir", outputDirectory],
      environment: validationEnvironment,
      shell: platform === "win32",
      observability: true
    }
  ];
}

function renderWorkspaceReport(summary) {
  const counts = summary.counts || {};
  const lines = [
    "# Creator Workspace validation report",
    "",
    "**Result:** " + summary.status.toUpperCase(),
    "",
    "| Passed | Failed | Blocked | Skipped |",
    "| ---: | ---: | ---: | ---: |",
    "| " + (counts.passed || 0) + " | " + (counts.failed || 0) + " | " + (counts.blocked || 0) + " | " + (counts.skipped || 0) + " |",
    "",
    "| Status | Command | Details |",
    "| --- | --- | --- |"
  ];
  for (const step of summary.steps || []) {
    const status = step.status === "passed" ? "PASS" :
      step.status === "failed" ? "FAIL" :
      step.status === "blocked" ? "BLOCKED" : "SKIPPED";
    const details = (step.reason || step.diagnostic || (step.failureTail || "").split("\n").at(-1) || "Completed")
      .replaceAll("|", "\\|")
      .replaceAll("\n", " ");
    lines.push("| " + status + " | " + step.label.replaceAll("|", "\\|") + " | " + details + " |");
  }
  lines.push("", "Started: " + summary.startedAt, "Completed: " + summary.completedAt, "");
  lines.push("Machine-readable details: summary.json", "");
  const runs = (summary.steps || []).flatMap(step =>
    (step.observabilityRuns || []).map(run => ({ step: step.label, ...run }))
  );
  if (runs.length) {
    lines.push("## Detailed platform output", "");
    for (const run of runs) {
      lines.push("- " + run.step + ": " + run.path + " (" + run.status + ")");
      for (const file of run.files || []) {
        lines.push("  - " + file.path + " — " + file.purpose);
      }
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function parseValidationOptions(argv) {
  const options = parseShortcutOptions(argv);
  if (options.envFile || options.envFileIfPresent) {
    throw new Error("The root validation runner does not load environment files; use a direct cw validate command for CLI environment options.");
  }
  if (options.app || options.dryRun) {
    throw new Error("Workspace validation only accepts --output-dir.");
  }
  return options;
}

export async function runValidation(options = {}) {
  const environment = options.environment || process.env;
  const workspaceRoot = options.workspaceRoot || ROOT;
  const outputDirectory = options.outputDirectory || ".output";
  const result = await runSteps({
    name: "validate-workspace",
    steps: createValidationSteps(environment, {
      outputDirectory,
      platform: options.platform || process.platform
    }),
    continueOnError: true,
    outputDirectory,
    environment,
    workspaceRoot,
    ...(options.execute ? { execute: options.execute } : {}),
    ...(options.write ? { write: options.write } : {}),
    ...(options.stdout ? { stdout: options.stdout } : {}),
    ...(options.stderr ? { stderr: options.stderr } : {})
  });
  const reportFile = path.join(path.dirname(result.summaryFile), "workspace-report.md");
  const { writeFile } = await import("node:fs/promises");
  await writeFile(reportFile, renderWorkspaceReport(result.summary) + "\n", { mode: 0o600 });
  process.stdout.write("\nWorkspace report: " + path.relative(workspaceRoot, reportFile).split(path.sep).join("/") + "\n");
  return { ...result, reportFile };
}

if (isDirectExecution(import.meta.url)) {
  try {
    const options = parseValidationOptions(process.argv.slice(2));
    const result = await runValidation(options);
    if (!result.success) process.exitCode = 1;
  } catch (error) {
    process.stderr.write("Workspace validation failed: " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  }
}
