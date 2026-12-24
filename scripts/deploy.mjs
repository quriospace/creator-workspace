import { isDirectExecution, parseShortcutOptions, resolveSourceCommit, runSteps } from "./runner.mjs";

const APP_NAMES = Object.freeze({ "idea-garden": "Idea Garden", "identity-hub": "Identity Hub" });

export function createDeploymentStep(environment = process.env, { app, outputDirectory = process.env.CW_OUTPUT_DIR || ".output", envFile, dryRun = false } = {}) {
  const name = APP_NAMES[app];
  if (!name) throw new Error("Deployment shortcut requires a supported --app (idea-garden or identity-hub).");
  if (!envFile) throw new Error("Deployment shortcuts require an explicit --env-file option.");
  const commandEnvironment = { ...environment, SOURCE_COMMIT: resolveSourceCommit(environment), CW_OUTPUT_DIR: outputDirectory };
  return {
    label: dryRun ? "Dry-run " + name + " Preview deployment" : "Deploy and live-verify " + name + " Preview",
    command: process.execPath,
    args: ["node_modules/@creator-workspace/platform-cli/bin/cw.mjs", "workflow", "deploy", "--app", app, "--profile", "preview", "--env-file", envFile, "--output-dir", outputDirectory, ...(dryRun ? ["--dry-run"] : [])],
    environment: commandEnvironment,
    observability: true
  };
}

if (isDirectExecution(import.meta.url)) {
  const options = parseShortcutOptions(process.argv.slice(2), { allowDryRun: true, requireApp: true });
  const result = await runSteps({ name: "deploy-" + options.app, steps: [createDeploymentStep(process.env, options)], outputDirectory: options.outputDirectory });
  if (!result.success) process.exitCode = 1;
}
