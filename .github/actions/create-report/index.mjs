import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function createReport(environment = process.env) {
  let report;
  try {
    report = JSON.parse(await readFile(environment.REPORT_DATA_FILE, "utf8"));
    if (!report || typeof report !== "object" || Array.isArray(report) ||
        typeof report.title !== "string" || !report.title.trim() ||
        typeof report.success !== "boolean" ||
        !Array.isArray(report.lines) || report.lines.some(line => typeof line !== "string")) {
      throw new Error("input does not match the shared report contract");
    }
  } catch (error) {
    report = {
      title: "Execution report",
      success: false,
      lines: [
        "Execution report: " + (error?.code === "ENOENT" ? "input file is missing" : (error?.message || "could not be read"))
      ]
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
  const report = await createReport();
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
