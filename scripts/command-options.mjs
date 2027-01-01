export function parseShortcutOptions(argv, { allowDryRun = false, requireApp = false } = {}) {
  const options = { outputDirectory: process.env.CW_OUTPUT_DIR || ".output", envFile: undefined, envFileIfPresent: undefined, app: undefined, dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--dry-run" && allowDryRun) { options.dryRun = true; continue; }
    if (["--output-dir", "--env-file", "--env-file-if-present", "--app"].includes(argument)) {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error(argument + " requires a value.");
      const key = { "--output-dir": "outputDirectory", "--env-file": "envFile", "--env-file-if-present": "envFileIfPresent", "--app": "app" }[argument];
      options[key] = value;
      index += 1; continue;
    }
    throw new Error("Unknown shortcut option: " + argument);
  }
  if (options.envFile && options.envFileIfPresent) throw new Error("Use either --env-file or --env-file-if-present, not both.");
  if (requireApp && !options.app) throw new Error("Deployment shortcut requires an explicit --app option.");
  return options;
}

export function createTestEnvironment(environment = process.env) {
  const names = ["PATH", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "TMPDIR", "CI", "GITHUB_ACTIONS"];
  const safe = Object.fromEntries(names
    .filter(name => typeof environment[name] === "string")
    .map(name => [name, environment[name]]));
  safe.NODE_ENV = "test";
  return safe;
}
