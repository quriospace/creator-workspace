import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCwCommand } from "./cw.mjs";
import { runNpmScriptCommand } from "./commands/npm-script.mjs";

export async function runCommand(options) {
  if (options.commandType === "cw") return runCwCommand(options);
  if (options.commandType === "npm-script") return runNpmScriptCommand(options);
  throw new Error("Unsupported command type: " + options.commandType);
}

async function main() {
  const result = await runCommand({
    commandType: process.env.COMMAND_TYPE,
    command: process.env.COMMAND,
    cwd: process.env.WORKING_DIRECTORY,
    cliPath: process.env.CLI_PATH,
    resultFile: process.env.RESULT_FILE
  });
  if (!result.success) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write("[run-command] " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  });
}
