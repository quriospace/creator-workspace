import { isDirectExecution, parseShortcutOptions, resolveSourceCommit, runSteps } from "./runner.mjs";

export function createDeploymentStep(environment = process.env, {
  outputDirectory = process.env.CW_OUTPUT_DIR || ".output",
  envFile,
  dryRun = false
} = {}) {
  if (!envFile) throw new Error("Deployment shortcuts require an explicit --env-file option.");
  const commandEnvironment = { ...environment, SOURCE_COMMIT: resolveSourceCommit(environment), CW_OUTPUT_DIR: outputDirectory };
  return {
    label: dryRun ? "Dry-run Identity Hub Preview deployment" : "Deploy and live-verify Identity Hub Preview",
    command: process.execPath,
    args: [
      "node_modules/@creator-workspace/platform-cli/bin/cw.mjs",
      "workflow", "deploy", "--app", "identity-hub", "--profile", "preview",
      "--env-file", envFile, "--output-dir", outputDirectory,
      ...(dryRun ? ["--dry-run"] : [])
    ],
    environment: commandEnvironment,
    observability: true
  };
}

if (isDirectExecution(import.meta.url)) {
  const options = parseShortcutOptions(process.argv.slice(2), { allowDryRun: true });
  const result = await runSteps({
    name: "deploy-identity-hub",
    steps: [createDeploymentStep(process.env, options)],
    outputDirectory: options.outputDirectory
  });
  if (!result.success) process.exitCode = 1;
}
