// Each command declares its accepted modes and supported option names.
// Boolean options are flags; all other declared options consume one value.
const COMMANDS = {
  apps: { modes: {
    list: { flags: ["json"], values: ["output-dir"] },
    resolve: { flags: ["json", "require-migrations"], values: ["app", "output-dir"] }
  } },
  diagnostics: { modes: { verify: { flags: [], values: ["directory", "report"] } } },
  workspaces: { modes: { prepare: { flags: [], values: [] } } },
  validate: { modes: { packages: { flags: ["contracts-only", "json", "skip-dependents"], values: ["group", "package", "result-file", "env-file", "output-dir"] } } },
  build: { options: { flags: ["all", "json"], values: ["app", "result-file", "env-file", "output-dir"] } },
  test: { options: { flags: ["all", "json"], values: ["app", "result-file", "env-file", "output-dir"] } },
  "test:live": { options: { flags: ["json"], values: ["app", "profile", "result-file", "env-file", "output-dir"] } },
  deploy: { options: { flags: ["dry-run", "json"], values: ["app", "profile", "artifact", "result-file", "env-file", "output-dir"] } },
  migrate: { modes: {
    plan: { flags: ["json"], values: ["app", "profile", "result-file", "env-file", "output-dir"] },
    apply: { flags: ["json"], values: ["app", "profile", "result-file", "env-file", "output-dir"] }
  } },
  workflow: { modes: {
    deploy: { flags: ["dry-run", "json"], values: ["app", "profile", "stage", "artifact", "result-file", "env-file", "output-dir"] },
    "migrate:plan": { flags: ["json"], values: ["app", "profile", "result-file", "env-file", "output-dir"] },
    "migrate:apply": { flags: ["json"], values: ["app", "profile", "result-file", "env-file", "output-dir"] }
  } }
};

function resolveCommand(command, values) {
  let mode;
  if (command === "workflow") {
    mode = values.shift();
    if (mode === "migrate") mode = "migrate:" + (values.shift() || "");
  } else if (["apps", "migrate", "validate", "diagnostics", "workspaces"].includes(command)) {
    mode = values[0] && !values[0].startsWith("--") ? values.shift() : undefined;
  }

  const definition = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : undefined;
  const fallbackMode = { migrate: "plan", validate: "packages", diagnostics: "verify", workspaces: "prepare" }[command];
  const options = definition?.modes
    ? (Object.hasOwn(definition.modes, mode)
        ? definition.modes[mode]
        : definition.modes[fallbackMode])
    : definition?.options;

  if (!options) {
    throw new Error("Unsupported command: " + String(command) +
      (command === "apps" ? " (use list or resolve)" : command === "diagnostics" ? " (use verify)" : ""));
  }
  return { mode, options };
}

function parseOptions(values, definition, command) {
  const options = {};
  const flags = new Set(definition.flags);
  const valueOptions = new Set(definition.values);

  for (let index = 0; index < values.length; index += 1) {
    const item = values[index];
    if (!item.startsWith("--")) throw new Error("Unexpected argument: " + item);

    const key = item.slice(2);
    if (Object.hasOwn(options, key)) {
      throw new Error("Option --" + key + " may be specified only once.");
    }
    if (!flags.has(key) && !valueOptions.has(key)) {
      throw new Error("Unsupported option for " + command + ": --" + key);
    }
    if (flags.has(key)) {
      options[key] = true;
      continue;
    }

    const value = values[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error("Option --" + key + " requires a value.");
    }
    options[key] = value;
    index += 1;
  }
  return options;
}

export function parseArguments(argv) {
  const values = [...argv];
  const command = values.shift();
  const { mode, options: definition } = resolveCommand(command, values);
  const options = parseOptions(values, definition, command);

  if (command === "workspaces" && mode !== "prepare") {
    throw new Error("Workspace command must be prepare.");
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
  if (command === "apps" && mode === "resolve" && !options.app) {
    throw new Error("Application resolution requires --app.");
  }
  if (options.all && !["build", "test"].includes(command)) {
    throw new Error("--all is supported only for build and test.");
  }
  if (options.all && options.app) throw new Error("Use either --all or --app, not both.");

  return { command, mode, options };
}
