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
  const summary = {
    scope: result.scope || "packages",
    status: result.status || "success",
    counts: result.counts || { passed: 0, failed: 0, blocked: 0, skipped: 0 },
    ...(result.selectedWorkspaces ? { selectedWorkspaces: result.selectedWorkspaces } : {}),
    ...(result.selected ? { selected: result.selected } : {}),
    results: (result.results || []).map(item => ({
      scope: item.scope,
      ownerId: item.ownerId,
      checkId: item.checkId,
      status: item.status,
      ...(item.diagnostic ? { diagnostic: item.diagnostic } : {}),
      ...(item.reason ? { reason: item.reason } : {})
    }))
  };
  if (json) return output(summary, true);
  const counts = summary.counts;
  process.stdout.write(summary.scope + " validation " + summary.status + ": " +
    counts.passed + " passed, " + counts.failed + " failed, " +
    counts.blocked + " blocked, " + counts.skipped + " skipped.\n");
  for (const item of summary.results.filter(check => check.status === "skipped")) {
    process.stdout.write("  SKIP " + [item.ownerId, item.checkId].filter(Boolean).join(" ") +
      (item.reason ? ": " + item.reason : "") + "\n");
  }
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

export async function writeResult(file, result, cwd = process.cwd()) {
  if (file) await writeFile(path.resolve(cwd, file), JSON.stringify(result, null, 2) + "\n");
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
