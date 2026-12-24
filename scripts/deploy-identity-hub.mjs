import { isDirectExecution, resolveSourceCommit, runSteps } from "./runner.mjs";

export function createDeploymentStep(environment = process.env, outputDirectory = ".output", dryRun = false) {
  const commandEnvironment = {
    ...environment,
    SOURCE_COMMIT: resolveSourceCommit(environment),
    CW_OUTPUT_DIR: outputDirectory
  };
  return {
    label: dryRun ? "Dry-run Identity Hub Preview deployment" : "Deploy and live-verify Identity Hub Preview",
    command: process.execPath,
    args: [
      "node_modules/@creator-workspace/platform-cli/bin/cw.mjs",
      "workflow", "deploy",
      "--app", "identity-hub",
      "--profile", "preview",
      "--env-file", ".env.preview",
      "--output-dir", outputDirectory,
      ...(dryRun ? ["--dry-run"] : [])
    ],
    environment: commandEnvironment,
    observability: true
  };
}

if (isDirectExecution(import.meta.url)) {
  const outputDirectory = process.env.CW_OUTPUT_DIR || ".output";
  const result = await runSteps({
    name: "deploy-identity-hub",
    steps: [createDeploymentStep(process.env, outputDirectory, process.argv.includes("--dry-run"))],
    outputDirectory
  });
  if (!result.success) process.exitCode = 1;
}
