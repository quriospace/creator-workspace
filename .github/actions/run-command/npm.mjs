import { appendFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { runNpmCommand as executeNpmCommand } from "../../../scripts/npm-runner.mjs";

export async function runNpmCommand({
  command,
  cwd,
  resultFile,
  environment = process.env,
  execute = spawnSync
}) {
  const result = await executeNpmCommand({
    command,
    cwd,
    resultFile,
    environment: { ...environment, CI: "true" },
    execute
  });
  if (environment.GITHUB_OUTPUT) {
    await appendFile(environment.GITHUB_OUTPUT, [
      "prepare-outcome=success",
      "execute-outcome=" + (result.status === "success" ? "success" : "failure"),
      "diagnostics-outcome=not-applicable",
      ""
    ].join("\n"));
  }
  return { success: result.status === "success", ...result };
}
