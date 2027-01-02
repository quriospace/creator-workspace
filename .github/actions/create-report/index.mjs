import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

function validResult(value, command) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    value.schemaVersion === 1 &&
    value.command === command &&
    ["success", "failure"].includes(value.status) &&
    Array.isArray(value.summary) &&
    value.summary.every(line => typeof line === "string");
}

async function readResult(file, command) {
  try {
    const value = JSON.parse(await readFile(file, "utf8"));
    return validResult(value, command)
      ? { value, error: null }
      : { value: null, error: "structured result does not match the command-result contract" };
  } catch (error) {
    return {
      value: null,
      error: error?.code === "ENOENT" ? "structured result is missing" : "structured result is not valid JSON"
    };
  }
}

export async function createCommandReport(environment = process.env) {
  const command = environment.COMMAND_TEXT || "";
  const prepare = environment.PREPARE_OUTCOME || "unknown";
  const execute = environment.EXECUTE_OUTCOME || "unknown";
  const diagnostics = environment.DIAGNOSTICS_OUTCOME;
  const { value, error } = await readResult(environment.RESULT_FILE, command);
  const success = prepare === "success" && execute === "success" && value?.status === "success";
  const lines = [
    "Command: " + (command || "(missing)"),
    "Revision: " + (environment.SHA || "(unknown)"),
    "Command result: " + (success ? "success" : "failure"),
    "Preparation: " + prepare,
    "Execution: " + execute
  ];
  if (diagnostics) lines.push("Diagnostics verification: " + diagnostics);
  if (error) lines.push("Structured result: " + error);
  if (value) lines.push(...value.summary);
  if (environment.WORKFLOW_RUN_URL) lines.push("Workflow run: " + environment.WORKFLOW_RUN_URL);
  return { title: "Command", success, lines };
}

async function main() {
  const report = await createCommandReport();
  if (!process.env.REPORT_FILE) throw new Error("REPORT_FILE is required.");
  await writeFile(process.env.REPORT_FILE, JSON.stringify(report, null, 2) + "\n");
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, "success=" + String(report.success) + "\n");
  process.stdout.write(report.lines.join("\n") + "\n");
  if (!report.success) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write("[create-report] " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  });
}
