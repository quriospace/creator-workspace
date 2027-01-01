import { appendFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCommandReport as createCanonicalCommandReport } from "./create-command-report.mjs";
import { createValidationCommandReport } from "./create-validation-command-report.mjs";

export async function createCommandReport(environment = process.env) {
  const isValidation = environment.COMMAND_TYPE === "cw" && /^cw\\s+validate(?:\\s|$)/.test(environment.COMMAND_TEXT || "");
  const report = isValidation
    ? await createValidationCommandReport(environment)
    : await createCanonicalCommandReport(environment);
  if (!report || typeof report !== "object" || Array.isArray(report) ||
      typeof report.title !== "string" || !report.title.trim() ||
      typeof report.success !== "boolean" ||
      !Array.isArray(report.lines) || report.lines.some(line => typeof line !== "string")) {
    return {
      title: "Command report",
      success: false,
      lines: ["Report data does not match the required command report contract."]
    };
  }
  return report;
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
