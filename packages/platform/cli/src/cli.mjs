export function parseArguments(argv) {
  const values = [...argv];
  const command = values.shift();
  let mode;
  if (["apps", "migrate", "validate"].includes(command)) {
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
    if (["json", "all", "require-migrations", "all-packages", "contracts-only", "skip-dependents"].includes(key)) {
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
    apps: mode === "list" ? ["json"] : mode === "resolve" ? ["app", "json", "require-migrations"] : null,
    validate: mode === "packages"
      ? ["variant", "base", "head", "package", "all-packages", "contracts-only", "json", "scope", "skip-dependents", "result-file"]
      : null,
    build: ["app", "all", "json", "result-file", "env-file"],
    test: ["app", "all", "json", "result-file", "env-file"],
    "test:live": ["app", "profile", "json", "result-file", "env-file"],
    deploy: ["app", "profile", "artifact", "all", "json", "result-file", "env-file"],
    migrate: ["app", "profile", "json", "result-file", "env-file"],
    workflow: mode === "deploy"
      ? ["app", "profile", "stage", "artifact", "json", "result-file", "env-file"]
      : mode?.startsWith("migrate:")
        ? ["app", "profile", "json", "result-file", "env-file"]
        : null
  }[command];

  if (!allowed) {
    throw new Error("Unsupported command: " + String(command) +
      (command === "apps" ? " (use list or resolve)" : ""));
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
  if (command === "validate" && options.variant && !["must", "browser", "all"].includes(options.variant)) {
    throw new Error("--variant must be must, browser or all.");
  }
  if (command === "validate" && Boolean(options.base) !== Boolean(options.head)) {
    throw new Error("Package validation requires both --base and --head.");
  }
  if (command === "validate" && (options.base || options.head) && options.scope !== "changed") {
    throw new Error("--base and --head are supported only with --scope changed.");
  }
  if (command === "validate" && options["all-packages"] && options.package) {
    throw new Error("Use either --all-packages or --package, not both.");
  }
  if (command === "validate" && options.scope && !["all", "changed"].includes(options.scope)) {
    throw new Error("--scope must be all or changed.");
  }
  if (command === "validate" && options.scope === "changed" &&
      (options.package || options["all-packages"])) {
    throw new Error("Changed scope cannot be combined with package or all-package targeting.");
  }
  if (command === "validate" && options.scope === "changed" && (!options.base || !options.head)) {
    throw new Error("Changed scope requires both --base and --head.");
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
