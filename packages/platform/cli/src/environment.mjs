import path from "node:path";
import { lstat, readFile } from "node:fs/promises";

function parseValue(value, lineNumber) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed[0] === "'" || trimmed[0] === '"') {
    const quote = trimmed[0];
    let end = -1;
    for (let index = 1; index < trimmed.length; index += 1) {
      if (trimmed[index] !== quote) continue;
      let slashes = 0;
      for (let cursor = index - 1; cursor > 0 && trimmed[cursor] === "\\"; cursor -= 1) slashes += 1;
      if (quote === "'" || slashes % 2 === 0) { end = index; break; }
    }
    const tail = end < 0 ? "" : trimmed.slice(end + 1).trim();
    if (end < 0 || (tail && !tail.startsWith("#"))) throw new Error("Invalid quoted value in environment file at line " + lineNumber + ".");
    const value = trimmed.slice(1, end);
    return quote === '"' ? value.replace(/\\(["\\nrt])/g, (_, escaped) => ({ '"': '"', "\\": "\\", n: "\n", r: "\r", t: "\t" })[escaped]) : value;
  }
  const comment = trimmed.search(/\s+#/);
  return (comment < 0 ? trimmed : trimmed.slice(0, comment)).trim();
}

export function parseEnvironmentFile(content) {
  const values = Object.create(null);
  for (const [index, raw] of String(content).split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) throw new Error("Invalid environment assignment at line " + (index + 1) + ".");
    values[match[1]] = parseValue(match[2], index + 1);
  }
  return Object.freeze({ ...values });
}

export async function loadEnvironment({ envFile, cwd = process.cwd(), baseEnvironment = process.env } = {}) {
  const selected = envFile || baseEnvironment.CW_ENV_FILE || ".env";
  const file = path.resolve(cwd, selected);
  let fileValues = {};
  try {
    const stat = await lstat(file);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Environment file must be a regular, non-symlink file: " + file);
    fileValues = parseEnvironmentFile(await readFile(file, "utf8"));
  } catch (error) {
    if (error?.code !== "ENOENT" || envFile || baseEnvironment.CW_ENV_FILE) throw error;
  }
  let githubVariables = {};
  const serializedVariables = baseEnvironment.CW_GITHUB_VARS;
  if (serializedVariables !== undefined && serializedVariables !== "") {
    let parsedVariables;
    try {
      parsedVariables = JSON.parse(serializedVariables);
    } catch {
      throw new Error("CW_GITHUB_VARS must contain a valid JSON object.");
    }
    if (!parsedVariables || typeof parsedVariables !== "object" || Array.isArray(parsedVariables)) {
      throw new Error("CW_GITHUB_VARS must contain a valid JSON object.");
    }
    for (const [name, value] of Object.entries(parsedVariables)) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(name) || typeof value !== "string") {
        throw new Error("CW_GITHUB_VARS contains an invalid environment variable.");
      }
      githubVariables[name] = value;
    }
  }
  const { CW_GITHUB_VARS: _serializedVariables, ...processEnvironment } = baseEnvironment;
  const environment = { ...fileValues, AI_ENABLED: "false", AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast", ...githubVariables, ...processEnvironment };
  if (!environment.AI_ENABLED) environment.AI_ENABLED = "false";
  if (!environment.AI_MODEL) environment.AI_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
  for (const [target, source] of [
    ["IDENTITY_PROVIDER_URL", "SUPABASE_URL"],
    ["IDENTITY_PROVIDER_PUBLISHABLE_KEY", "SUPABASE_PUBLISHABLE_KEY"],
    ["APP_CONFIG_IDENTITY_PROVIDER_URL", "SUPABASE_URL"],
    ["APP_CONFIG_IDENTITY_PROVIDER_PUBLISHABLE_KEY", "SUPABASE_PUBLISHABLE_KEY"],
    ["APP_CONFIG_IDENTITY_TURNSTILE_SITE_KEY", "TURNSTILE_SITE_KEY"],
    ["APP_CONFIG_IDENTITY_HUB_URL", "IDENTITY_HUB_URL"]
  ]) {
    if (!Object.hasOwn(environment, target) && typeof environment[source] === "string") {
      environment[target] = environment[source];
    }
  }
  return Object.freeze(environment);
}
