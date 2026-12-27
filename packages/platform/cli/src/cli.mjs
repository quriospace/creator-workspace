export function parseArguments(argv) {
  const values = [...argv];
  const command = values.shift();
  let mode;
  if (["apps", "packages", "migrate", "validate", "diagnostics", "workspaces"].includes(command)) {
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
    if (["json", "all", "require-migrations", "include-dependents", "dry-run"].includes(key)) {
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
    packages: mode === "list" ? ["json"] : mode === "resolve" ? ["package", "json"] : null,
    diagnostics: ["directory", "report"],
    workspaces: mode === "prepare" ? [] : mode === "list" ? ["json"] : mode === "resolve" ? ["workspace", "json"] : [],
    validate: ["package", "app", "workspace", "tag", "scope", "all", "json", "include-dependents", "result-file", "env-file", "output-dir"],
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
  if (command === "workspaces" && !["prepare", "list", "resolve"].includes(mode)) {
    throw new Error("Workspace command must be prepare, list or resolve.");
  }
  for (const key of Object.keys(options)) {
    if (!allowed.includes(key)) throw new Error("Unsupported option for " + command + ": --" + key);
  }
  if (command === "migrate" && !["plan", "apply"].includes(mode)) {
    throw new Error("Migration command must be plan or apply.");
  }
  if (command === "validate" && !["packages", "apps", "workspaces", "plan"].includes(mode)) {
    throw new Error("Validation command must be packages, apps, workspaces or plan.");
  }
  if (command === "diagnostics" && mode !== "verify") {
    throw new Error("Diagnostics command must be verify.");
  }
  if (command === "validate" && ((mode === "packages" && options.app) || (mode === "apps" && options.package) || (mode === "workspaces" && (options.package || options.app)))) {
    throw new Error("The selected validation scope does not accept that target selector.");
  }
  if (command === "validate" && mode !== "plan" && options.scope) throw new Error("--scope is supported only with validate plan.");
  if (command === "validate" && mode === "plan" && options.scope && !["packages", "apps", "workspaces"].includes(options.scope)) throw new Error("--scope must be packages, apps or workspaces.");
  if (command === "validate" && mode === "plan" && options.package && (options.scope || "workspaces") !== "packages") throw new Error("--package requires --scope packages in a validation plan.");
  if (command === "validate" && mode === "plan" && options.app && (options.scope || "workspaces") !== "apps") throw new Error("--app requires --scope apps in a validation plan.");
  if (command === "validate" && mode === "plan" && options.package && options.app) throw new Error("A validation plan accepts one entity selector.");
  if (command === "validate" && options["include-dependents"] && !(mode === "packages" || (mode === "plan" && (options.scope || "workspaces") === "packages"))) {
    throw new Error("--include-dependents is supported only for package validation.");
  }
  if (command === "packages" && mode === "resolve" && !options.package) {
    throw new Error("Package resolution requires --package.");
  }
  if (command === "workspaces" && mode === "resolve" && !options.workspace) {
    throw new Error("Workspace resolution requires --workspace.");
  }
  if (command === "apps" && mode === "resolve" && !options.app) {
    throw new Error("Application resolution requires --app.");
  }
  if (options.all && !["build", "test", "validate"].includes(command)) {
    throw new Error("--all is supported only for build, test and validation.");
  }
  if (options.all && options.app && command !== "validate") throw new Error("Use either --all or --app, not both.");
  return { command, mode, options };
}
