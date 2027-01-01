import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, parseShortcutOptions } from "./command-options.mjs";
import { isDirectExecution, runSteps } from "./step-sequence-runner.mjs";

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
  return runSteps({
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
