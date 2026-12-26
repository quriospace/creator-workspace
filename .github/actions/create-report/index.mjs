import { appendFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCwCommandReport } from "./create-cw-command-report.mjs";
import { createNpmCommandReport } from "./create-npm-command-report.mjs";

export { createCwCommandReport } from "./create-cw-command-report.mjs";

export async function createCommandReport(environment = process.env) {
  let report;
  if (environment.REPORT_TYPE === "cw") {
    report = await createCwCommandReport(environment);
  } else if (environment.REPORT_TYPE === "npm") {
    report = await createNpmCommandReport(environment);
  } else {
    report = {
      title: "Command report",
      success: false,
      lines: ["Report type must be cw or npm."]
    };
  }

  if (!report || typeof report !== "object" || Array.isArray(report) ||
      typeof report.title !== "string" || !report.title.trim() ||
      typeof report.success !== "boolean" ||
      !Array.isArray(report.lines) || report.lines.some(line => typeof line !== "string")) {
    report = {
      title: "Command report",
      success: false,
      lines: ["Report data does not match the required title, success and lines fields."]
    };
  }

  report.lines = [...report.lines];
  if (environment.SHA && !report.lines.some(line => line.startsWith("Revision: "))) {
    report.lines.push("Revision: " + environment.SHA);
  }
  if (environment.WORKFLOW_RUN_URL && !report.lines.some(line => line.startsWith("Workflow run: "))) {
    report.lines.push("Workflow run: " + environment.WORKFLOW_RUN_URL);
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
