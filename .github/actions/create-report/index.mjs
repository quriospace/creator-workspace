import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function createCommandReport(environment = process.env) {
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
  if (result?.data?.deployment?.url) lines.push("Deployment URL: " + result.data.deployment.url);
  if (environment.WORKFLOW_RUN_URL) lines.push("Workflow run: " + environment.WORKFLOW_RUN_URL);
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

async function readSharedReport(environment) {
  try {
    const report = JSON.parse(await readFile(environment.REPORT_DATA_FILE, "utf8"));
    if (!report || typeof report !== "object" || Array.isArray(report) ||
        typeof report.title !== "string" || !report.title.trim() ||
        typeof report.success !== "boolean" ||
        !Array.isArray(report.lines) || report.lines.some(line => typeof line !== "string")) {
      throw new Error("report input does not match the shared report contract");
    }
    return report;
  } catch (error) {
    const commandName = environment.COMMAND_TEXT || "";
    const command = commandName
      ? (commandName.startsWith("npm run ") ? commandName : "npm run " + commandName)
      : "(missing)";
    return {
      title: "npm command",
      success: false,
      lines: [
        "Command: " + command,
        "Revision: " + (environment.SHA || "(unknown)"),
        "Command result: failure",
        "Execution report: " + (error?.code === "ENOENT" ? "input file is missing" : (error?.message || "could not be read"))
      ]
    };
  }
}

export async function createReport(environment = process.env) {
  const report = environment.REPORT_DATA_FILE
    ? await readSharedReport(environment)
    : await createCommandReport(environment);
  if (environment.WORKFLOW_RUN_URL && !report.lines.some(line => line.startsWith("Workflow run: "))) {
    report.lines.push("Workflow run: " + environment.WORKFLOW_RUN_URL);
  }
  if (environment.SHA && !report.lines.some(line => line.startsWith("Revision: "))) {
    report.lines.push("Revision: " + environment.SHA);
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
