export function parseArguments(argv) {
  const values = [...argv];
  const command = values.shift();
  let mode;
  if (["apps", "migrate", "validate", "diagnostics", "workspaces"].includes(command)) {
    mode = values[0] && !values[0].startsWith("--") ? values.shift() : undefined;
  }
  if (command === "workflow") {
    mode = values.shift();
    if (mode === "migrate") {
      const operation = values.shift();
      mode = "migrate:" + (operation || "");
    }
  }

  const options = {};
  for (let index = 0; index < values.length; index += 1) {
    const item = values[index];
    if (!item.startsWith("--")) throw new Error("Unexpected argument: " + item);
    const key = item.slice(2);
    if (Object.hasOwn(options, key)) throw new Error("Option --" + key + " may be specified only once.");
    if (["json", "all", "require-migrations", "contracts-only", "skip-dependents", "dry-run"].includes(key)) {
      options[key] = true;
      continue;
    }
    if (!values[index + 1] || values[index + 1].startsWith("--")) {
      throw new Error("Option --" + key + " requires a value.");
    }
    options[key] = values[index + 1];
    index += 1;
  }

  const allowed = {
    apps: mode === "list" ? ["json", "output-dir"] : mode === "resolve" ? ["app", "json", "require-migrations", "output-dir"] : null,
    diagnostics: ["directory", "report"],
    workspaces: mode === "prepare" ? [] : mode === "plan" ? ["boundary", "trusted-root", "json"] : null,
    validate: ["group", "package", "contracts-only", "json", "skip-dependents", "result-file", "env-file", "output-dir"],
    build: ["app", "all", "json", "result-file", "env-file", "output-dir"],
    test: ["app", "all", "json", "result-file", "env-file", "output-dir"],
    "test:live": ["app", "profile", "json", "result-file", "env-file", "output-dir"],
    deploy: ["app", "profile", "artifact", "dry-run", "json", "result-file", "env-file", "output-dir"],
    migrate: ["app", "profile", "json", "result-file", "env-file", "output-dir"],
    workflow: mode === "deploy"
      ? ["app", "profile", "stage", "artifact", "dry-run", "json", "result-file", "env-file", "output-dir"]
      : mode?.startsWith("migrate:")
        ? ["app", "profile", "json", "result-file", "env-file", "output-dir"]
        : null
  }[command];

  if (!allowed) {
    throw new Error("Unsupported command: " + String(command) +
      (command === "apps" ? " (use list or resolve)" : command === "diagnostics" ? " (use verify)" : ""));
  }
  for (const key of Object.keys(options)) {
    if (!allowed.includes(key)) throw new Error("Unsupported option for " + command + ": --" + key);
  }
  if (command === "migrate" && !["plan", "apply"].includes(mode)) {
    throw new Error("Migration command must be plan or apply.");
  }
  if (command === "validate" && mode !== "packages") {
    throw new Error("Validation command must be packages.");
  }
  if (command === "diagnostics" && mode !== "verify") {
    throw new Error("Diagnostics command must be verify.");
  }
  if (command === "workspaces" && !["prepare", "plan"].includes(mode)) {
    throw new Error("Workspace command must be plan or prepare.");
  }
  if (command === "apps" && mode === "resolve" && !options.app) {
    throw new Error("Application resolution requires --app.");
  }
  if (options.all && !["build", "test"].includes(command)) {
    throw new Error("--all is supported only for build and test.");
  }
  if (options.all && options.app) throw new Error("Use either --all or --app, not both.");
  return { command, mode, options };
}
