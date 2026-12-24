import path from "node:path";
import { writeFile } from "node:fs/promises";

export function safeMessage(error) {
  return String(error instanceof Error ? error.message : error)
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[redacted]@")
    .replace(/(token|secret|password)=([^\s&]+)/gi, "$1=[redacted]");
}

export function output(value, json = false) {
  process.stdout.write(JSON.stringify(value, null, json ? 0 : 2) + "\n");
}

export function outputValidationSummary(result, json = false) {
  const records = result.contractsOnly ? result.packages : result.selected;
  const summary = {
    status: "success",
    contractsOnly: Boolean(result.contractsOnly),
    ...(result.group ? { group: result.group } : {}),
    ...(result.scope ? { scope: result.scope } : {}),
    packageCount: records.length,
    packages: records.map(record => ({ id: record.id, path: record.relative }))
  };
  if (json) return output(summary, true);
  process.stdout.write((result.contractsOnly ? "Package contracts validated" : "Package validation passed") +
    ": " + records.length + " package" + (records.length === 1 ? "" : "s") + ".\n");
}

export function outputOperationSummary(result, json = false) {
  if (json) return output(result, true);
  const profile = result.profile ? " (" + result.profile + ")" : "";
  if (result.workflow) {
    process.stdout.write((result.dryRun ? "DRY RUN " : "") +
      result.workflow + " workflow" + profile + ": " + result.status + "\n");
    for (const item of result.results || []) {
      process.stdout.write("  " + (item.result?.status === "success" ? "PASS " : "FAIL ") + item.operation + "\n");
    }
    if (result.dryRun) {
      process.stdout.write("  SKIP live verification (no deployment was uploaded)\n");
      process.stdout.write("  No Worker upload or secret writes were performed.\n");
    }
    return;
  }
  const application = result.application?.name || result.application?.id || "application";
  const dryRun = Boolean(result.data?.deployment?.dryRun);
  process.stdout.write((dryRun ? "DRY RUN " : "") +
    (result.operation || "operation") + ": " + application + profile + " — " + result.status + "\n");
  if (dryRun) process.stdout.write("  No Worker upload or secret writes were performed.\n");
  const url = result.data?.deployment?.url;
  if (url) process.stdout.write("  URL: " + url + "\n");
}

export function relative(root, directory) {
  return path.relative(root, directory) || ".";
}

export async function writeResult(file, result) {
  if (file) await writeFile(path.resolve(file), JSON.stringify(result, null, 2) + "\n");
}

/** Render platform events at the CLI boundary; platform packages never own presentation. */
export function renderPlatformEvent(event, json = false) {
  if (json) { process.stdout.write(JSON.stringify({ event }) + "\n"); return; }
  if (event.type.endsWith(".output") && typeof event.data.chunk === "string") {
    (event.data.stream === "stderr" ? process.stderr : process.stdout).write(event.data.chunk);
    return;
  }
  const details = event.data.packageId || event.data.applicationId || event.data.operation || event.data.workflow || "";
  process.stdout.write("[cw] " + event.type + (details ? " " + details : "") + "\n");
}

export function outputToolSummary(result, json = false) {
  if (json) return output(result, true);
  const name = result.tool?.name || result.tool?.id || "tool";
  const profile = result.profile ? " (" + result.profile + ")" : "";
  process.stdout.write((result.operation || "tools") + ": " + name + profile + " — " + result.status + "\n");
  if (result.deployment?.target) process.stdout.write("  Target: " + result.deployment.target + "\n");
  if (result.deployment?.endpoint) process.stdout.write("  URL: " + result.deployment.endpoint + "\n");
  if (result.pullRequestNumber) process.stdout.write("  Cleaned PR Preview: #" + result.pullRequestNumber + "\n");
}
