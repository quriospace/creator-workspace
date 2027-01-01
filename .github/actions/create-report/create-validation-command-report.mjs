import { readFile } from "node:fs/promises";
import { createCommandReport } from "./create-command-report.mjs";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

async function readResult(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

function validInventory(inventory, executed) {
  return isRecord(inventory) &&
    ["workspaces", "packages", "applications"].every(key =>
      isRecord(inventory[key]) &&
      Array.isArray(inventory[key].discovered) &&
      Array.isArray(inventory[key].selected)) &&
    isRecord(inventory.checks) &&
    Array.isArray(inventory.checks.planned) &&
    (!executed || Array.isArray(inventory.checks.executed));
}

function validationResultError(result, commandText) {
  if (!isRecord(result)) return "structured result must be a JSON object";

  if (/^cw\s+validate\s+plan(?:\s|$)/.test(commandText)) {
    if (Object.hasOwn(result, "status") ||
        !["packages", "apps", "workspaces"].includes(result.scope) ||
        !["pre", "live"].includes(result.phase) ||
        !Array.isArray(result.workspaces) ||
        !Array.isArray(result.checks) ||
        !validInventory(result.inventory, false)) {
      return "validation plan does not match the plan result contract";
    }
    return null;
  }

  if (!["success", "failure"].includes(result.status) ||
      !["packages", "apps", "workspaces"].includes(result.scope) ||
      !["pre", "live"].includes(result.phase) ||
      !isRecord(result.counts) ||
      !["passed", "failed", "blocked", "skipped"].every(key => validCount(result.counts[key])) ||
      !Array.isArray(result.results) ||
      !validInventory(result.inventory, true)) {
    return "validation result does not match the execution result contract";
  }
  return null;
}

export async function createValidationCommandReport(environment = process.env) {
  const report = await createCommandReport(environment);
  if (environment.EXECUTE_OUTCOME !== "success") return report;

  const result = await readResult(environment.RESULT_FILE);
  const resultError = result
    ? validationResultError(result, environment.COMMAND_TEXT || "")
    : report.resultError || "structured result is unavailable";
  report.resultError = resultError;
  if (resultError) report.success = false;

  if (result && !resultError && result.scope) {
    const inventory = result.inventory || {};
    const packages = inventory.packages || {};
    const applications = inventory.applications || {};
    const workspaces = inventory.workspaces || {};
    const checks = inventory.checks || {};
    report.lines.push("Validation scope: " + result.scope + " (" + result.phase + ")");
    report.lines.push("Inventory: " + (workspaces.discovered || []).length + " workspaces, " +
      (packages.discovered || []).length + " packages, " +
      (applications.discovered || []).length + " applications discovered.");
    report.lines.push("Selected targets: " + (packages.selected || []).length + " packages, " +
      (applications.selected || []).length + " applications, " +
      (workspaces.selected || []).length + " workspaces.");
    report.lines.push("Checks: " + (checks.planned || []).length + " planned, " +
      (checks.executed || []).length + " executed; " +
      (result.counts?.passed || 0) + " passed, " +
      (result.counts?.failed || 0) + " failed, " +
      (result.counts?.blocked || 0) + " blocked, " +
      (result.counts?.skipped || 0) + " skipped.");
  }
  if (resultError && !report.lines.some(line => line.startsWith("Structured result: "))) {
    report.lines.push("Structured result: " + resultError);
  }
  const statusLine = report.lines.findIndex(line => line.startsWith("Command result: "));
  if (statusLine !== -1) report.lines[statusLine] = "Command result: " + (report.success ? "success" : "failure");
  return report;
}
