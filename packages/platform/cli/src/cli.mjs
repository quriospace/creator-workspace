// Declarative command definitions keep parsing, supported modes and option validation in one place.
const COMMANDS = Object.freeze({
  apps: { modes: {
    list: { flags: ["json"], values: ["output-dir"] },
    resolve: { flags: ["json", "require-migrations"], values: ["app", "output-dir"] }
  } },
  packages: { modes: {
    list: { flags: ["json"], values: [] },
    resolve: { flags: ["json"], values: ["package"] }
  } },
  diagnostics: { modes: { verify: { flags: [], values: ["directory", "report"] } } },
  workspaces: { modes: {
    prepare: { flags: [], values: [] },
    list: { flags: ["json"], values: [] },
    resolve: { flags: ["json"], values: ["workspace"] }
  } },
  validate: { modes: {
    packages: {
      flags: ["all", "json"],
      values: ["package", "workspace", "tag", "result-file", "env-file", "output-dir"]
    },
    apps: {
      flags: ["all", "json"],
      values: ["app", "workspace", "tag", "result-file", "env-file", "output-dir"]
    },
    workspaces: {
      flags: ["all", "json"],
      values: ["workspace", "tag", "result-file", "env-file", "output-dir"]
    },
    plan: {
      flags: ["all", "json"],
      values: ["scope", "package", "app", "workspace", "tag", "result-file", "env-file", "output-dir"]
    }
  } },
  build: { flags: ["all", "json"], values: ["app", "result-file", "env-file", "output-dir"] },
  test: { flags: ["all", "json"], values: ["app", "result-file", "env-file", "output-dir"] },
  "test:live": { flags: ["json"], values: ["app", "profile", "result-file", "env-file", "output-dir"] },
  deploy: {
    flags: ["dry-run", "json"],
    values: ["app", "profile", "artifact", "result-file", "env-file", "output-dir"]
  },
  migrate: { modes: {
    validate: { flags: ["json"], values: ["app", "result-file", "env-file", "output-dir"] },
    status: { flags: ["json"], values: ["app", "result-file", "env-file", "output-dir"] },
    plan: { flags: ["json"], values: ["app", "target", "steps", "result-file", "env-file", "output-dir"] },
    apply: { flags: ["json"], values: ["app", "target", "steps", "result-file", "env-file", "output-dir"] }
  } },
  workflow: { modes: {
    deploy: {
      flags: ["dry-run", "json"],
      values: ["app", "profile", "stage", "artifact", "result-file", "env-file", "output-dir"]
    },
    "migrate:validate": { flags: ["json"], values: ["app", "result-file", "env-file", "output-dir"] },
    "migrate:status": { flags: ["json"], values: ["app", "result-file", "env-file", "output-dir"] },
    "migrate:plan": { flags: ["json"], values: ["app", "target", "steps", "result-file", "env-file", "output-dir"] },
    "migrate:apply": { flags: ["json"], values: ["app", "target", "steps", "result-file", "env-file", "output-dir"] }
  } }
});

function resolveCommand(command, values) {
  let mode;
  if (command === "workflow") {
    mode = values.shift();
    if (mode === "migrate") mode = "migrate:" + (values.shift() || "");
  } else if (COMMANDS[command]?.modes) {
    mode = values[0] && !values[0].startsWith("--") ? values.shift() : undefined;
  }
  const definition = COMMANDS[command];
  const options = definition?.modes
    ? (Object.hasOwn(definition.modes, mode) ? definition.modes[mode] : undefined)
    : definition;
  if (!options) {
    const expected = { apps: " (use list or resolve)", diagnostics: " (use verify)" }[command] || "";
    const required = {
      packages: "Package command must be list or resolve.",
      workspaces: "Workspace command must be prepare, list or resolve.",
      validate: "Validation command must be packages, apps, workspaces or plan.",
      migrate: "Migration command must be validate, status, plan or apply.",
      diagnostics: "Diagnostics command must be verify."
    };
    throw new Error(required[command] || ("Unsupported command: " + String(command) + expected));
  }
  return { mode, definition: options };
}

function parseOptions(values, definition, command) {
  const options = {};
  const flags = new Set(definition.flags || []);
  const valueOptions = new Set(definition.values || []);
  for (let index = 0; index < values.length; index += 1) {
    const item = values[index];
    if (!item.startsWith("--")) throw new Error("Unexpected argument: " + item);
    const key = item.slice(2);
    if (Object.hasOwn(options, key)) throw new Error("Option --" + key + " may be specified only once.");
    if (!flags.has(key) && !valueOptions.has(key)) {
      throw new Error("Unsupported option for " + command + ": --" + key);
    }
    if (flags.has(key)) { options[key] = true; continue; }
    const value = values[index + 1];
    if (!value || value.startsWith("--")) throw new Error("Option --" + key + " requires a value.");
    options[key] = value;
    index += 1;
  }
  return options;
}

export function parseArguments(argv) {
  const values = [...argv];
  const command = values.shift();
  const { mode, definition } = resolveCommand(command, values);
  const options = parseOptions(values, definition, command);

  if (command === "apps" && mode === "resolve" && !options.app) throw new Error("Application resolution requires --app.");
  if (command === "packages" && mode === "resolve" && !options.package) throw new Error("Package resolution requires --package.");
  if (command === "workspaces" && mode === "resolve" && !options.workspace) throw new Error("Workspace resolution requires --workspace.");
  if (command === "validate") {
    if ((mode === "packages" && options.app) || (mode === "apps" && options.package) || (mode === "workspaces" && (options.package || options.app))) {
      throw new Error("The selected validation scope does not accept that target selector.");
    }
    if (mode === "plan" && options.scope && !["packages", "apps", "workspaces"].includes(options.scope)) throw new Error("--scope must be packages, apps or workspaces.");
    if (mode === "plan" && options.package && (options.scope || "workspaces") !== "packages") throw new Error("--package requires --scope packages in a validation plan.");
    if (mode === "plan" && options.app && (options.scope || "workspaces") !== "apps") throw new Error("--app requires --scope apps in a validation plan.");
    if (mode === "plan" && options.package && options.app) throw new Error("A validation plan accepts one entity selector.");
  }
  if (options.all && !["build", "test", "validate"].includes(command)) {
    throw new Error("--all is supported only for build, test and validation.");
  }
  if (options.all && options.app && command !== "validate") throw new Error("Use either --all or --app, not both.");
  if (options.steps !== undefined && (!/^[1-9][0-9]*$/.test(options.steps) || !Number.isSafeInteger(Number(options.steps)))) throw new Error("Option --steps must be a positive safe integer.");
  if (options.target !== undefined && !/^[0-9]{3,}_[a-z0-9][a-z0-9_-]*\.sql$/.test(options.target)) throw new Error("Option --target must be a migration filename.");
  return { command, mode, options };
}
