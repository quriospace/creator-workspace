import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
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
  if (!resultFile && !environment.CW_RESULT_FILE) {
    throw new Error("A command result file is required.");
  }

  const outputFile = path.resolve(cwd, environment.CW_RESULT_FILE || resultFile);
  await mkdir(path.dirname(outputFile), { recursive: true, mode: 0o700 });
  await rm(outputFile, { force: true });
  const commandEnvironment = {
    ...environment,
    CW_RESULT_FILE: outputFile,
    CW_OUTPUT_DIR: environment.CW_OUTPUT_DIR || ".output"
  };
  const result = execute(process.execPath, [
    cliPath, "command", "run", "--text", command
  ], { cwd, env: commandEnvironment, stdio: "inherit" });
  if (result.error) throw result.error;

  let envelope = null;
  let resultError = null;
  try {
    envelope = JSON.parse(await readFile(outputFile, "utf8"));
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope) ||
        envelope.schemaVersion !== 1 || envelope.command !== command ||
        !["success", "failure"].includes(envelope.status) ||
        !Array.isArray(envelope.summary) ||
        !envelope.summary.every(line => typeof line === "string")) {
      throw new Error("Structured CW command result does not match the command-result contract.");
    }
  } catch (error) {
    resultError = error?.message || String(error);
  }
  return {
    success: !result.error && result.status === 0 && !resultError && envelope?.status === "success",
    exitCode: result.status ?? null,
    ...(resultError ? { resultError } : {}),
    ...(envelope ? { envelope } : {})
  };
}
