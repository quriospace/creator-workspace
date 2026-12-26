import { readFile } from "node:fs/promises";

export async function createNpmCommandReport(environment = process.env) {
  try {
    const report = JSON.parse(await readFile(environment.INPUT_REPORT_FILE, "utf8"));
    if (!report || typeof report !== "object" || Array.isArray(report) ||
        typeof report.title !== "string" || !report.title.trim() ||
        typeof report.success !== "boolean" ||
        !Array.isArray(report.lines) || report.lines.some(line => typeof line !== "string")) {
      throw new Error("input does not match the report contract");
    }
    return report;
  } catch (error) {
    return {
      title: "npm command",
      success: false,
      lines: [
        "Command: npm run (report unavailable)",
        "Execution report: " + (error?.code === "ENOENT" ? "input file is missing" : (error?.message || "could not be read"))
      ]
    };
  }
}
