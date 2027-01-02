import { appendFile, mkdir, readFile, rm } from "node:fs/promises";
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
  const commandEnvironment = {
    ...environment,
    CW_RESULT_FILE: path.resolve(cwd, environment.CW_RESULT_FILE || resultFile),
    CW_OUTPUT_DIR: environment.CW_OUTPUT_DIR || ".output"
  };
  await mkdir(path.dirname(commandEnvironment.CW_RESULT_FILE), { recursive: true, mode: 0o700 });
  await rm(commandEnvironment.CW_RESULT_FILE, { force: true });
  const result = execute(process.execPath, [
    cliPath, "command", "run", "--text", command
  ], { cwd, env: commandEnvironment, stdio: "inherit" });
  if (result.error) throw result.error;

  let lifecycle = {
    prepare: "failure",
    execute: result.status === 0 ? "success" : "failure",
    diagnostics: "skipped"
  };
  try {
    const envelope = JSON.parse(await readFile(commandEnvironment.CW_RESULT_FILE, "utf8"));
    if (envelope?.schemaVersion === 1 &&
        ["success", "failure"].includes(envelope.status) &&
        envelope.lifecycle && ["success", "failure"].includes(envelope.lifecycle.prepare) &&
        ["success", "failure", "skipped"].includes(envelope.lifecycle.execute) &&
        ["success", "failure", "skipped"].includes(envelope.lifecycle.diagnostics)) {
      lifecycle = envelope.lifecycle;
    } else {
      lifecycle.execute = "failure";
    }
  } catch {
    lifecycle.execute = "failure";
  }
  if (environment.GITHUB_OUTPUT) {
    await appendFile(environment.GITHUB_OUTPUT,
      "prepare-outcome=" + lifecycle.prepare + "\n" +
      "execute-outcome=" + lifecycle.execute + "\n" +
      "diagnostics-outcome=" + lifecycle.diagnostics + "\n");
  }
  return {
    success: result.status === 0 && lifecycle.prepare === "success" && lifecycle.execute === "success",
    exitCode: result.status ?? null,
    outcomes: lifecycle
  };
}
