import { readFile } from "node:fs/promises";

export function resolveDeploymentUrl(result) {
  const candidates = [
    result?.data?.deployment?.url,
    result?.deployment?.url,
    result?.url,
    ...(Array.isArray(result?.results)
      ? result.results.filter(item => item?.operation === "deploy").map(item => item?.result?.data?.deployment?.url || item?.result?.deployment?.url || item?.result?.url)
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

export async function createCwCommandReport(environment = process.env) {
  const prepare = environment.PREPARE_OUTCOME || "unknown";
  const execute = environment.EXECUTE_OUTCOME || "unknown";
  const diagnostics = environment.DIAGNOSTICS_OUTCOME || "skipped";
  const upload = environment.UPLOAD_OUTCOME || "skipped";
  const commandText = environment.COMMAND_TEXT || "";
  const command = commandText.replace(/^\/cw\s+/, "cw ").trim().split(/\s+/)[1] || "";
  const requiresResult = !["validate", "apps"].includes(command);
  let result = null, resultError = null;
  if (environment.RESULT_FILE) {
    try { result = JSON.parse(await readFile(environment.RESULT_FILE, "utf8")); }
    catch (error) {
      if (requiresResult) resultError = error?.code === "ENOENT" ? "required result file is missing" : "result file is not valid JSON";
    }
  } else if (requiresResult) resultError = "result file path was not provided";
  if (requiresResult && !result && !resultError) resultError = "required operation result is missing";
  if (requiresResult && result &&
      (typeof result !== "object" || Array.isArray(result) || !["success", "failure"].includes(result.status))) {
    resultError = "operation result has no valid status";
  }

  const resultSuccess = !resultError && (!requiresResult || result?.status === "success");
  const success = prepare === "success" && execute === "success" && resultSuccess;
  const diagnosticsRequired = prepare === "success";
  const diagnosticsVerified = diagnosticsRequired && diagnostics === "success";
  const artifactUploaded = diagnosticsRequired && upload === "success";
  const diagnosticsStatus = diagnosticsRequired ? (diagnosticsVerified ? "success" : diagnostics) : "skipped";
  const uploadStatus = diagnosticsRequired ? (artifactUploaded ? "success" : upload) : "skipped";
  const lines = [
    "Command: " + (commandText || "(missing)"),
    "Revision: " + (environment.SHA || "(unknown)"),
    "Command result: " + (success ? "success" : "failure"),
    "Preparation: " + prepare,
    "Execution: " + execute,
    "Diagnostics verification: " + diagnosticsStatus,
    "Diagnostics artifact upload: " + uploadStatus
  ];
  if (resultError) lines.push("Operation result: " + resultError);
  if (result?.operation) lines.push("Operation: " + result.operation);
  if (result?.application?.id) lines.push("Application: " + result.application.id);
  const deploymentUrl = resolveDeploymentUrl(result);
  if (deploymentUrl) lines.push("Deployment URL: " + deploymentUrl);
  return {
    title: "cw command",
    success,
    diagnostics: {
      verified: diagnosticsVerified,
      artifactUploaded,
      verificationOutcome: diagnosticsStatus,
      uploadOutcome: uploadStatus
    },
    lines,
    result,
    resultError
  };
}
