const CONTROL = /[\u0000-\u001f\u007f]/;

/** Parse a single cw or /cw command without invoking a shell. */
export function parseCommandText(value) {
  if (typeof value !== "string" || CONTROL.test(value)) throw new TypeError("Command text must be a single line of printable text.");
  let source = value.trim();
  if (source.startsWith("/cw ")) source = source.slice(4);
  else if (source.startsWith("cw ")) source = source.slice(3);
  else throw new Error("Command text must begin with cw or /cw.");
  if (!source.trim()) throw new Error("A cw command is required.");
  const tokens = [];
  let token = "", quote = null, started = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (character === quote) quote = null;
      else if (character === "\\" && quote === '"' && index + 1 < source.length) token += source[++index];
      else token += character;
      started = true;
      continue;
    }
    if (character === "'" || character === '"') { quote = character; started = true; continue; }
    if (character === "\\") {
      if (index + 1 >= source.length) throw new Error("Command text ends with an incomplete escape.");
      token += source[++index]; started = true; continue;
    }
    if (/\s/.test(character)) {
      if (started) { tokens.push(token); token = ""; started = false; }
      continue;
    }
    if ([";", "|", "&", "<", ">", "`"].includes(character)) throw new Error("Shell operators are not supported in cw command text.");
    token += character; started = true;
  }
  if (quote) throw new Error("Command text contains an unclosed quote.");
  if (started) tokens.push(token);
  if (!tokens.length) throw new Error("A cw command is required.");
  return Object.freeze(tokens);
}

/** Parse command prepare|execute --text <raw-command>. */
export function parseCommandInvocation(argv) {
  if (!Array.isArray(argv) || argv.length !== 3 ||
      !["prepare", "execute", "run"].includes(argv[0]) || argv[1] !== "--text" ||
      typeof argv[2] !== "string" || !argv[2].trim()) {
    throw new Error("Use command prepare|execute|run --text <cw-command>.");
  }
  return Object.freeze({ mode: argv[0], text: argv[2] });
}
