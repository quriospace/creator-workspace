import { isDirectExecution, resolveSourceCommit, runSteps } from "./runner.mjs";

export function createDeploymentStep(environment = process.env, outputDirectory = ".output") {
  const commandEnvironment = {
    ...environment,
    SOURCE_COMMIT: resolveSourceCommit(environment),
    CW_OUTPUT_DIR: outputDirectory
  };
  return {
    label: "Deploy and live-verify Identity Hub Preview",
    command: "cw",
    args: [
      "workflow", "deploy",
      "--app", "identity-hub",
      "--profile", "preview",
      "--env-file", ".env.preview",
      "--output-dir", outputDirectory
    ],
    environment: commandEnvironment,
    observability: true
  };
}

if (isDirectExecution(import.meta.url)) {
  const outputDirectory = process.env.CW_OUTPUT_DIR || ".output";
  const result = await runSteps({
    name: "deploy-identity-hub",
    steps: [createDeploymentStep(process.env, outputDirectory)],
    outputDirectory
  });
  if (!result.success) process.exitCode = 1;
}
