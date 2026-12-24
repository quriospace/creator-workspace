import { appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function requiresRootTests(commandText = "") {
  const tokens = String(commandText).trim().split(/\s+/);
  if (tokens[0] === "/cw") tokens[0] = "cw";
  return tokens[0] === "cw" && tokens[1] === "validate" && tokens[2] === "packages";
}

export function runRootTests({
  commandText = "",
  always = false,
  environment = process.env,
  platform = process.platform,
  execute = spawnSync,
  workspaceRoot = ROOT
} = {}) {
  if (!always && !requiresRootTests(commandText)) return { outcome: "skipped", result: null };
  const windows = platform === "win32";
  const result = execute(windows ? "npm.cmd" : "npm", ["test"], {
    cwd: workspaceRoot,
    env: environment,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    shell: windows
  });
  const outcome = result.error || result.signal || result.status !== 0 ? "failure" : "success";
  return { outcome, result };
}

function parseArguments(argv) {
  const options = { commandText: "", always: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--always") { options.always = true; continue; }
    if (argument === "--command") {
      const value = argv[++index];
      if (!value || value.startsWith("--")) throw new Error("--command requires a value.");
      options.commandText = value;
      continue;
    }
    throw new Error("Unknown option: " + argument);
  }
  if (!options.always && !options.commandText) throw new Error("Provide --command or --always.");
  return options;
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const { outcome, result } = runRootTests(options);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "outcome=" + outcome + "\n");
  if (outcome === "skipped") {
    process.stdout.write("Root workspace tests skipped for this command.\n");
    return;
  }
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (outcome === "failure") {
    process.stderr.write(result.error?.message || (result.signal ? "Root tests terminated by " + result.signal : "Root tests exited with status " + result.status) + "\n");
    process.exitCode = 1;
    return;
  }
  process.stdout.write("Root workspace tests passed.\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { process.stderr.write("[cw] " + error.message + "\n"); process.exitCode = 1; });
}
