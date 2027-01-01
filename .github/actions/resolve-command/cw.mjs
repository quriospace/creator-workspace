export function resolveCwCommand(value) {
  if (typeof value !== "string" || !value.startsWith("cw ")) {
    throw new Error("CW commands must start with cw.");
  }
  return { commandType: "cw", command: value };
}
