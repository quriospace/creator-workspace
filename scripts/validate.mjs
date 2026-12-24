import { createTestEnvironment, isDirectExecution, parseShortcutOptions, runSteps } from "./runner.mjs";

export function createValidationSteps(environment = process.env, {
  outputDirectory = process.env.CW_OUTPUT_DIR || ".output",
  envFile
} = {}) {
  if (!envFile) throw new Error("Validation shortcut requires an explicit --env-file option.");
  const safeEnvironment = { ...createTestEnvironment(environment), CW_OUTPUT_DIR: outputDirectory };
  return [
    {
      label: "Run root workspace integration and architecture tests",
      command: process.platform === "win32" ? "npm.cmd" : "npm",
      args: ["test"],
      environment: safeEnvironment,
      shell: process.platform === "win32"
    },
    {
      label: "Validate every declared workspace package",
      command: process.execPath,
      args: [
        "node_modules/@creator-workspace/platform-cli/bin/cw.mjs",
        "validate", "packages", "--all-packages",
        "--env-file", envFile, "--output-dir", outputDirectory
      ],
      environment: safeEnvironment,
      observability: true
    }
  ];
}

if (isDirectExecution(import.meta.url)) {
  const options = parseShortcutOptions(process.argv.slice(2));
  const result = await runSteps({
    name: "validate-workspace",
    steps: createValidationSteps(process.env, options),
    outputDirectory: options.outputDirectory
  });
  if (!result.success) process.exitCode = 1;
}
