export function parseArguments(argv) {
  const values = [...argv], command = values.shift(), options = {};
  let mode;
  if (command === "migrate" && values[0] && !values[0].startsWith("--")) mode = values.shift();
  if (command === "apps" && values[0] && !values[0].startsWith("--")) mode = values.shift();
  for (let index = 0; index < values.length; index += 1) {
    const item = values[index];
    if (!item.startsWith("--")) throw new Error("Unexpected argument: " + item);
    const key = item.slice(2);
    if (["json", "all"].includes(key)) { options[key] = true; continue; }
    if (!values[index + 1] || values[index + 1].startsWith("--")) throw new Error("Option --" + key + " requires a value.");
    options[key] = values[index + 1];
    index += 1;
  }
  const allowed = {
    apps: ["json"],
    build: ["app", "all", "json", "result-file", "env-file"],
    test: ["app", "all", "json", "result-file", "env-file"],
    "test:live": ["app", "profile", "json", "result-file", "env-file"],
    deploy: ["app", "trusted-app", "profile", "artifact", "json", "result-file", "env-file"],
    migrate: ["app", "profile", "json", "result-file", "env-file"]
  }[command];
  if (!allowed) throw new Error("Unsupported operation: " + String(command));
  if (command === "apps" && mode !== "list") throw new Error("Use cw apps list.");
  for (const key of Object.keys(options)) if (!allowed.includes(key)) throw new Error("Unsupported option for " + command + ": --" + key);
  if (command === "migrate" && !["plan", "apply"].includes(mode)) throw new Error("Migration command must be plan or apply.");
  if (options.all && !["build", "test"].includes(command)) throw new Error("--all is supported only for build and test.");
  if (options.all && options.app) throw new Error("Use either --all or --app, not both.");
  return { command, mode, options };
}
