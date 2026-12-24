import { createTestEnvironment, isDirectExecution, runSteps } from "./runner.mjs";

export function createValidationSteps(environment = process.env, outputDirectory = ".output") {
  const safeEnvironment = {
    ...createTestEnvironment(environment),
    CW_OUTPUT_DIR: outputDirectory
  };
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
        "--env-file", ".env.preview",
        "--output-dir", outputDirectory
      ],
      environment: safeEnvironment,
      observability: true
    }
  ];
}

if (isDirectExecution(import.meta.url)) {
  const outputDirectory = process.env.CW_OUTPUT_DIR || ".output";
  const result = await runSteps({
    name: "validate-workspace",
    steps: createValidationSteps(process.env, outputDirectory),
    outputDirectory
  });
  if (!result.success) process.exitCode = 1;
}
