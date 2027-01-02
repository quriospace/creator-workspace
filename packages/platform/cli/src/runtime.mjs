import path from "node:path";
import { writeFile } from "node:fs/promises";
import { createPlatformRedactor } from "@creator-workspace/platform-observability";

export function safeMessage(error) {
  return String(error instanceof Error ? error.message : error)
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[redacted]@")
    .replace(/(token|secret|password)=([^\s&]+)/gi, "$1=[redacted]");
}

export function output(value, json = false) {
  process.stdout.write(JSON.stringify(value, null, json ? 0 : 2) + "\n");
}

export function outputValidationSummary(result, json = false, redactor = createPlatformRedactor()) {
  const summary = {
    scope: result.scope || "packages",
    phase: result.phase || "pre",
    status: result.status || "success",
    counts: result.counts || { passed: 0, failed: 0, blocked: 0, skipped: 0 },
    ...(result.selectedWorkspaces ? { selectedWorkspaces: result.selectedWorkspaces } : {}),
    ...(result.selected ? { selected: result.selected } : {}),
    inventory: result.inventory || null,
    results: (result.results || []).map(item => Object.fromEntries([
      "scope", "workspaceId", "ownerId", "ownerPath", "checkId", "taskId", "executor",
      "script", "required", "tags", "phase", "status", "reason", "diagnostic",
      "exitCode", "signal", "startedAt", "completedAt", "durationMs", "sourceCommit", "data"
    ].filter(key => item[key] !== undefined).map(key => [key, item[key]])))
  };
  const safeSummary = redactor.value(summary);
  if (json) return output(safeSummary, true);

  const counts = safeSummary.counts;
  process.stdout.write(safeSummary.scope + " validation " + safeSummary.status + ": " +
    counts.passed + " passed, " + counts.failed + " failed, " +
    counts.blocked + " blocked, " + counts.skipped + " skipped.\n");

  const inventory = safeSummary.inventory;
  if (inventory) {
    const workspaces = inventory.workspaces || {};
    const packages = inventory.packages || {};
    const applications = inventory.applications || {};
    const checks = inventory.checks || {};
    const inventoryLine = (items, label) => {
      const values = items || [];
      const selected = values.filter(item => item.selected).length;
      return values.length + " " + label + (values.length === 1 ? "" : "s") +
        " discovered (" + selected + " selected)";
    };
    process.stdout.write("Inventory: " +
      inventoryLine(workspaces, "workspace") + ", " +
      inventoryLine(packages, "package") + ", " +
      inventoryLine(applications, "application") + ".\n");
    process.stdout.write("Checks: " + (checks.planned || []).length + " planned, " +
      (checks.executed || []).length + " executed.\n");
  }

  const failures = safeSummary.results.filter(item => item.status === "failed" || item.status === "blocked");
  const skipped = safeSummary.results.filter(item => item.status === "skipped").length;
  process.stdout.write("\nTask results (" + safeSummary.results.length + "):\n");
  for (const item of safeSummary.results) {
    const ownerPath = item.ownerPath ? " [" + item.ownerPath + "]" : "";
    const timing = item.durationMs === undefined ? "" : " (" + item.durationMs + " ms)";
    const task = item.taskId ? " task=" + item.taskId : "";
    const label = item.status === "passed" ? "PASS" :
      item.status === "failed" ? "FAIL" :
      item.status === "blocked" ? "BLOCKED" : "SKIP";
    const detail = item.diagnostic || (item.status === "skipped" ? item.reason : null);
    process.stdout.write("  " + label + " " + item.ownerId + ownerPath + " / " +
      item.checkId + task + timing + (detail ? " — " + detail : "") + "\n");
  }
  if (!failures.length) process.stdout.write("\nSummary: all executed validation checks passed.\n");
  else process.stdout.write("\nSummary: " + failures.length + " failed or blocked check(s).\n");
  if (skipped) process.stdout.write("Skipped: " + skipped + " optional checks not selected.\n");

}

export function outputOperationSummary(result, json = false) {
  if (json) return output(result, true);
  const profile = result.profile ? " (" + result.profile + ")" : "";
  if (result.workflow) {
    process.stdout.write((result.dryRun ? "DRY RUN " : "") +
      result.workflow + " workflow" + profile + ": " + result.status + "\n");
    const urls = new Set();
    function collectUrls(value, depth = 0) {
      if (!value || typeof value !== "object" || depth > 8) return;
      for (const [key, child] of Object.entries(value)) {
        if (key === "url" && typeof child === "string") {
          try {
            const url = new URL(child);
            if (url.protocol === "https:" && !url.username && !url.password) urls.add(url.href);
          } catch {}
        } else if (child && typeof child === "object") collectUrls(child, depth + 1);
      }
    }
    collectUrls(result);
    for (const item of result.results || []) {
      process.stdout.write("  " + (item.result?.status === "success" ? "PASS " : "FAIL ") + item.operation + "\n");
    }
    for (const url of urls) process.stdout.write("  Deployment URL: " + url + "\n");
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

export async function writeResult(file, result, cwd = process.cwd(), redactor) {
  if (file) {
    const value = redactor ? redactor.value(result) : result;
    await writeFile(path.resolve(cwd, file), JSON.stringify(value, null, 2) + "\n");
  }
}

/** Render platform events at the CLI boundary; platform packages never own presentation. */
export function renderPlatformEvent(event, json = false, redactor = createPlatformRedactor(), rawOutput = true) {
  const safeEvent = redactor.value(event);
  if (json) { process.stdout.write(JSON.stringify({ event: safeEvent }) + "\n"); return; }
  if (!rawOutput) return;
  if (event.type === "task.started") {
    const name = event.data.name || event.taskId || "unnamed task";
    process.stdout.write("\n========== TASK START: " + redactor.text(name) +
      " [" + event.taskId + "] ==========\n");
    return;
  }
  if (event.type === "task.completed" || event.type === "task.failed") {
    const status = event.type === "task.failed" ? "FAILED" :
      String(event.data.status || "completed").toUpperCase();
    process.stdout.write("========== TASK END: " + status +
      " [" + event.taskId + "] ==========\n");
    return;
  }
  if (event.type.endsWith(".output") && typeof event.data.chunk === "string") {
    (event.data.stream === "stderr" ? process.stderr : process.stdout).write(redactor.text(event.data.chunk));
    return;
  }
  const details = event.data.packageId || event.data.applicationId || event.data.operation || event.data.workflow || "";
  process.stdout.write("[cw] " + event.type + (details ? " " + details : "") + "\n");
}
