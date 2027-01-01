export function resolveNpmScriptCommand(value) {
  if (typeof value !== "string" || !value.startsWith("npm run ")) {
    throw new Error("npm commands must start with npm run.");
  }
  const command = value.slice("npm run ".length).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9:_-]*$/.test(command)) {
    throw new Error("Use exactly: npm run <declared-script-name>.");
  }
  return { commandType: "npm-script", command };
}
