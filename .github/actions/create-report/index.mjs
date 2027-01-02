import { appendFile, readFile } from "node:fs/promises";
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

const MAX_REPORT_BYTES = 32 * 1024;
const MAX_REPORT_LINE_BYTES = 2048;

function compactReport(title, success, sourceLines) {
  const lines = sourceLines.map(line => {
    let value = String(line);
    if (Buffer.byteLength(value) <= MAX_REPORT_LINE_BYTES) return value;
    while (Buffer.byteLength(value) > MAX_REPORT_LINE_BYTES - 32) value = value.slice(0, -128);
    return value + " … [line truncated]";
  });
  const baseBytes = Buffer.byteLength(JSON.stringify({ title, success, lines: [] }));
  const lineBytes = lines.map(line => Buffer.byteLength(JSON.stringify(line)));
  let usedBytes = baseBytes;
  let kept = 0;
  while (kept < lines.length) {
    const cost = lineBytes[kept] + (kept ? 1 : 0);
    if (usedBytes + cost > MAX_REPORT_BYTES) break;
    usedBytes += cost;
    kept++;
  }
  if (kept === lines.length) return { title, success, lines };

  let omitted = lines.length - kept;
  let notice = "[" + omitted + " additional report line(s) omitted to stay within the GitHub output budget.]";
  while (kept > 0) {
    const noticeBytes = Buffer.byteLength(JSON.stringify(notice)) + 1;
    if (usedBytes + noticeBytes <= MAX_REPORT_BYTES) break;
    kept--;
    usedBytes -= lineBytes[kept] + (kept ? 1 : 0);
    omitted++;
    notice = "[" + omitted + " additional report line(s) omitted to stay within the GitHub output budget.]";
  }
  return { title, success, lines: [...lines.slice(0, kept), notice] };
}

function failureDetails(value) {
  const lines = [];
  if (typeof value?.resultError === "string" && value.resultError) {
    lines.push("Command diagnostic: " + value.resultError);
  }
  if (Number.isInteger(value?.exitCode) && value.exitCode !== 0) {
    lines.push("Subprocess exit: " + value.exitCode);
  }
  if (typeof value?.signal === "string" && value.signal) {
    lines.push("Subprocess signal: " + value.signal);
  }
  for (const step of Array.isArray(value?.lifecycle?.steps) ? value.lifecycle.steps : []) {
    if (step.status !== "failed") continue;
    lines.push("Failed step: " + step.label + (step.diagnostic ? " — " + step.diagnostic : ""));
    if (step.failureTail) lines.push("Failure output: " + step.failureTail);
  }
  for (const item of Array.isArray(value?.data?.results) ? value.data.results : []) {
    if (item.status !== "failed") continue;
    const owner = item.ownerId || item.ownerPath || item.workspaceId || item.scope;
    const check = [owner, item.checkId].filter(Boolean).join(" / ");
    lines.push("Failed check: " + (check || "validation") +
      (item.diagnostic ? " — " + item.diagnostic : ""));
  }
  return lines;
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
  if (value) lines.push(...failureDetails(value), ...value.summary);
  if (environment.WORKFLOW_RUN_URL) lines.push("Workflow run: " + environment.WORKFLOW_RUN_URL);
  return compactReport("Command", success, lines);
}

async function main() {
  const report = await createCommandReport();
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT,
      "success=" + String(report.success) + "\n" +
      "report-json=" + JSON.stringify(report) + "\n");
  }
  process.stdout.write(report.lines.join("\n") + "\n");
  if (!report.success) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write("[create-report] " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  });
}
