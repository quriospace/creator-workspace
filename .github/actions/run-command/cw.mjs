import { spawnSync } from "node:child_process";

export async function runCwCommand({
  command,
  cwd,
  cliPath,
  resultFile,
  environment = process.env,
  execute = spawnSync
}) {
  if (typeof command !== "string" || !command.startsWith("cw ")) {
    throw new Error("CW commands must retain the complete 'cw ' prefix.");
  }
  if (!cliPath) throw new Error("The bootstrapped CW CLI path is required.");
  const commandEnvironment = {
    ...environment,
    CW_RESULT_FILE: environment.CW_RESULT_FILE || resultFile,
    CW_OUTPUT_DIR: environment.CW_OUTPUT_DIR || ".output"
  };
  const result = execute(process.execPath, [
    cliPath, "command", "run", "--text", command
  ], { cwd, env: commandEnvironment, stdio: "inherit" });
  if (result.error) throw result.error;
  return { success: result.status === 0, exitCode: result.status ?? null };
}
