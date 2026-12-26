import { Command } from "commander";

const OPTION_FLAGS = Object.freeze({
  json: "--json",
  all: "--all",
  app: "--app <app>",
  "require-migrations": "--require-migrations",
  "output-dir": "--output-dir <path>",
  directory: "--directory <path>",
  report: "--report <path>",
  group: "--group <name>",
  package: "--package <package-id>",
  "contracts-only": "--contracts-only",
  "skip-dependents": "--skip-dependents",
  "result-file": "--result-file <path>",
  "env-file": "--env-file <path>",
  profile: "--profile <profile>",
  artifact: "--artifact <path>",
  "dry-run": "--dry-run",
  stage: "--stage <stage>"
});

const OPTION_PROPERTIES = Object.freeze({
  "require-migrations": "requireMigrations",
  "output-dir": "outputDir",
  "contracts-only": "contractsOnly",
  "skip-dependents": "skipDependents",
  "result-file": "resultFile",
  "env-file": "envFile",
  "dry-run": "dryRun"
});

function addOptions(command, names) {
  for (const name of names) command.option(OPTION_FLAGS[name]);
  return command;
}

function addLeaf(parent, name, commandName, mode, names, capture) {
  const command = addOptions(new Command(name), names);
  command.addHelpOption(false).addHelpCommand(false);
  command.action(() => {
    capture({
      command: commandName,
      mode,
      options: Object.fromEntries(names.map(name => {
        const property = OPTION_PROPERTIES[name] || name;
        return [name, command.opts()[property]];
      }).filter(([, value]) => value !== undefined && value !== false))
    });
  });
  parent.addCommand(command);
  return command;
}

function createProgram(capture) {
  const program = new Command();
  program.name("cw").exitOverride().addHelpOption(false).addHelpCommand(false);
  program.configureOutput({ writeOut: () => {}, writeErr: () => {} });

  const apps = new Command("apps").addHelpOption(false).addHelpCommand(false);
  addLeaf(apps, "list", "apps", "list", ["json", "output-dir"], capture);
  addLeaf(apps, "resolve", "apps", "resolve", ["app", "json", "require-migrations", "output-dir"], capture);
  program.addCommand(apps);

  const diagnostics = new Command("diagnostics").addHelpOption(false).addHelpCommand(false);
  addLeaf(diagnostics, "verify", "diagnostics", "verify", ["directory", "report"], capture);
  program.addCommand(diagnostics);

  const workspaces = new Command("workspaces").addHelpOption(false).addHelpCommand(false);
  addLeaf(workspaces, "prepare", "workspaces", "prepare", [], capture);
  program.addCommand(workspaces);

  const validate = new Command("validate").addHelpOption(false).addHelpCommand(false);
  addLeaf(validate, "packages", "validate", "packages", ["group", "package", "contracts-only", "skip-dependents", "json", "result-file", "env-file", "output-dir"], capture);
  program.addCommand(validate);

  for (const name of ["build", "test"]) {
    addLeaf(program, name, name, undefined, ["app", "all", "json", "result-file", "env-file", "output-dir"], capture);
  }
  addLeaf(program, "test:live", "test:live", undefined, ["app", "profile", "json", "result-file", "env-file", "output-dir"], capture);
  addLeaf(program, "deploy", "deploy", undefined, ["app", "profile", "artifact", "dry-run", "json", "result-file", "env-file", "output-dir"], capture);

  const migrate = new Command("migrate").addHelpOption(false).addHelpCommand(false);
  addLeaf(migrate, "plan", "migrate", "plan", ["app", "profile", "json", "result-file", "env-file", "output-dir"], capture);
  addLeaf(migrate, "apply", "migrate", "apply", ["app", "profile", "json", "result-file", "env-file", "output-dir"], capture);
  program.addCommand(migrate);

  const workflow = new Command("workflow").addHelpOption(false).addHelpCommand(false);
  addLeaf(workflow, "deploy", "workflow", "deploy", ["app", "profile", "stage", "artifact", "dry-run", "json", "result-file", "env-file", "output-dir"], capture);
  const workflowMigrate = new Command("migrate").addHelpOption(false).addHelpCommand(false);
  addLeaf(workflowMigrate, "plan", "workflow", "migrate:plan", ["app", "profile", "json", "result-file", "env-file", "output-dir"], capture);
  addLeaf(workflowMigrate, "apply", "workflow", "migrate:apply", ["app", "profile", "json", "result-file", "env-file", "output-dir"], capture);
  workflow.addCommand(workflowMigrate);
  program.addCommand(workflow);

  return program;
}

function commandError(argv, error) {
  const root = argv[0];
  if (error.code === "commander.unknownOption") {
    const option = String(error.message).match(/'(--[^']+)'/)?.[1] || "unknown";
    return new Error("Unsupported option: " + option);
  }
  if (error.code === "commander.optionMissingArgument") {
    const option = String(error.message).match(/'(--[^']+)'/)?.[1] || "Option";
    return new Error(option + " requires a value.");
  }
  if (root === "workspaces") return new Error("Workspace command must be prepare.");
  if (root === "diagnostics") return new Error("Diagnostics command must be verify.");
  if (root === "validate") return new Error("Validation command must be packages.");
  if (root === "migrate") return new Error("Migration command must be plan or apply.");
  if (root === "apps") return new Error("Unsupported application command (use list or resolve).");
  return new Error("Unsupported command: " + String(root));
}

export function parseArguments(argv) {
  if (!Array.isArray(argv) || !argv.length) throw new Error("A cw command is required.");
  const seen = new Set();
  for (const token of argv) {
    if (!token.startsWith("--")) continue;
    const name = token.split("=", 1)[0];
    if (seen.has(name)) throw new Error("Option " + name + " may be specified only once.");
    seen.add(name);
  }

  let result;
  const program = createProgram(value => { result = value; });
  try {
    program.parse(argv, { from: "user" });
  } catch (error) {
    throw commandError(argv, error);
  }
  if (!result) throw commandError(argv, { code: "commander.unknownCommand" });
  const { command, mode, options } = result;
  if (command === "apps" && mode === "resolve" && !options.app) {
    throw new Error("Application resolution requires --app.");
  }
  if (options.all && !["build", "test"].includes(command)) {
    throw new Error("--all is supported only for build and test.");
  }
  if (options.all && options.app) throw new Error("Use either --all or --app, not both.");
  return result;
}
