import { parseShortcutOptions } from "./command-options.mjs";
import { isDirectExecution, runSteps } from "./step-sequence-runner.mjs";

const APP_NAMES = Object.freeze({ "idea-garden": "Idea Garden", "identity-hub": "Identity Hub" });

export function createDeploymentStep(environment = process.env, { app, outputDirectory = process.env.CW_OUTPUT_DIR || ".output", envFile, envFileIfPresent, dryRun = false } = {}) {
  const name = APP_NAMES[app];
  if (!name) throw new Error("Deployment shortcut requires a supported --app (idea-garden or identity-hub).");
  if (!envFile && !envFileIfPresent) throw new Error("Deployment shortcuts require an explicit environment-file option.");
  if (envFile && envFileIfPresent) throw new Error("Use either --env-file or --env-file-if-present, not both.");
  const commandEnvironment = { ...environment, CW_OUTPUT_DIR: outputDirectory };
  return {
    label: dryRun ? "Dry-run " + name + " Preview deployment" : "Deploy and live-verify " + name + " Preview",
    command: process.execPath,
    args: ["node_modules/@creator-workspace/platform-cli/bin/cw.mjs", "workflow", "deploy", "--app", app, "--profile", "preview", ...(envFile ? ["--env-file", envFile] : ["--env-file-if-present", envFileIfPresent]), "--output-dir", outputDirectory, ...(dryRun ? ["--dry-run"] : [])],
    environment: commandEnvironment,
    observability: true
  };
}

if (isDirectExecution(import.meta.url)) {
  const options = parseShortcutOptions(process.argv.slice(2), { allowDryRun: true, requireApp: true });
  const result = await runSteps({ name: "deploy-" + options.app, steps: [createDeploymentStep(process.env, options)], outputDirectory: options.outputDirectory });
  if (!result.success) process.exitCode = 1;
}
