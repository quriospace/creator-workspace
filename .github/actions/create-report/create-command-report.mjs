import { readFile } from "node:fs/promises";

function deploymentUrl(result) {
  const candidates = [
    result?.data?.deployment?.url,
    result?.deployment?.url,
    result?.url,
    ...(Array.isArray(result?.results)
      ? result.results.filter(item => item?.operation === "deploy").map(item =>
        item?.result?.data?.deployment?.url || item?.result?.deployment?.url || item?.result?.url)
      : [])
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== "string" || !candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" && !url.username && !url.password) return url.href;
    } catch {}
  }
  return null;
}

async function readResult(file) {
  if (!file) return { value: null, error: "result file path was not provided" };
  try {
    return { value: JSON.parse(await readFile(file, "utf8")), error: null };
  } catch (error) {
    return {
      value: null,
      error: error?.code === "ENOENT" ? "result file is missing" : "result file is not valid JSON"
    };
  }
}

export async function createCommandReport(environment = process.env) {
  const commandType = environment.COMMAND_TYPE;
  const commandText = environment.COMMAND_TEXT || "";
  const prepare = environment.PREPARE_OUTCOME || "unknown";
  const execute = environment.EXECUTE_OUTCOME || "unknown";
  const diagnostics = commandType === "cw"
    ? environment.DIAGNOSTICS_OUTCOME || "unknown"
    : "not required";
  const upload = environment.UPLOAD_OUTCOME || "skipped";
  const resultRecord = await readResult(environment.RESULT_FILE);
  const result = resultRecord.value;
  const resultError = resultRecord.error;
  const resultUnavailable = execute === "success" && !result;
  const resultFailed = result?.status === "failure" || result?.success === false;
  const success = (commandType === "cw" || commandType === "npm") &&
    prepare === "success" && execute === "success" &&
    !resultUnavailable && !resultFailed;

  const lines = [
    "Command: " + (commandText || "(missing)"),
    "Revision: " + (environment.SHA || "(unknown)"),
    "Command result: " + (success ? "success" : "failure"),
    "Preparation: " + prepare,
    "Execution: " + execute
  ];
  if (commandType === "cw") lines.push("Diagnostics verification: " + diagnostics);
  if (resultError && execute === "success") lines.push("Structured result: " + resultError);
  const url = deploymentUrl(result);
  if (url) lines.push("Deployment URL: " + url);
  if (result?.scope) {
    lines.push("Validation scope: " + result.scope + " (" + (result.phase || "pre") + ")");
    const inventory = result.inventory || {};
    const packages = inventory.packages || {};
    const applications = inventory.applications || {};
    const workspaces = inventory.workspaces || {};
    const checks = inventory.checks || {};
    lines.push("Inventory: " + (workspaces.discovered || []).length + " workspaces, " +
      (packages.discovered || []).length + " packages, " +
      (applications.discovered || []).length + " applications discovered.");
    lines.push("Validation targets: " + (packages.selected || []).length + " packages selected (" +
      (packages.eligible || []).length + " eligible, " + (packages.excluded || []).length + " excluded), " +
      (applications.selected || []).length + " selected applications, " +
      (workspaces.selected || []).length + " selected workspaces.");
    lines.push("Checks: " + (checks.planned || []).length + " planned, " +
      (checks.executed || []).length + " executed; " +
      (result.counts?.passed || 0) + " passed, " +
      (result.counts?.failed || 0) + " failed, " +
      (result.counts?.blocked || 0) + " blocked, " +
      (result.counts?.skipped || 0) + " skipped.");
    for (const item of packages.excluded || []) {
      lines.push("Excluded package: " + item.id + " (" + item.path + ") — " + item.reason);
    }
  }
  if (environment.OUTPUT_ARTIFACT_URL) {
    lines.push("Complete command output: " + environment.OUTPUT_ARTIFACT_URL);
  } else {
    lines.push("Complete command output: artifact unavailable (" + upload + ")");
  }
  if (environment.WORKFLOW_RUN_URL) lines.push("Workflow run: " + environment.WORKFLOW_RUN_URL);

  return {
    title: commandType === "cw" ? "Creator Workspace command" : "npm command",
    success,
    commandType,
    command: commandText,
    revision: environment.SHA || null,
    resultError: execute === "failure" ? null : resultError,
    outputArtifactUrl: environment.OUTPUT_ARTIFACT_URL || null,
    diagnostics: commandType === "cw" ? {
      verified: diagnostics === "success",
      verificationOutcome: diagnostics,
      uploadOutcome: upload
    } : null,
    lines
  };
}
