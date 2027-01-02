import { spawnSync } from "node:child_process";
import { createPlatformTask } from "@creator-workspace/platform-foundation";

function tail(value, count = 16) {
  return String(value || "").trim().split(/\r?\n/).slice(-count).join("\n");
}

function diagnosticFor(result) {
  if (result.error) {
    return result.error.code
      ? result.error.code + ": " + result.error.message
      : result.error.message;
  }
  if (result.signal) return "Process was terminated by " + result.signal + ".";
  if (result.status !== 0) return "Process exited with status " + result.status + ".";
  return null;
}

/**
 * Execute an ordered set of child tasks. This layer owns sequencing only:
 * event capture, output persistence and result aggregation belong to consumers.
 */
export async function runSteps({
  name,
  steps,
  continueOnError = false,
  environment = process.env,
  workspaceRoot = process.cwd(),
  execute = spawnSync,
  events,
  parentTask,
  taskId,
  write = (stream, value) => stream.write(value),
  stdout = process.stdout,
  stderr = process.stderr,
  redactor
}) {
  if (typeof name !== "string" || !name.trim()) throw new TypeError("A task sequence name is required.");
  if (!Array.isArray(steps)) throw new TypeError("Task sequence steps must be an array.");

  const rootTask = parentTask
    ? parentTask.child({ source: "platform-orchestration" })
    : createPlatformTask({ events, taskId, source: "platform-orchestration" });
  const redact = value => redactor?.text ? redactor.text(String(value || "")) : String(value || "");
  const records = [];
  let failure = null;
  const startedAt = new Date().toISOString();
  await rootTask.start({ name, taskCount: steps.length });

  try {
    for (const [index, step] of steps.entries()) {
      const task = rootTask.child({ source: "platform-orchestration" });
      const skipReason = typeof step.skipIf === "function" ? step.skipIf(records) : step.skipReason;
      const record = {
        id: step.id || null,
        label: step.label || step.id || "Task " + (index + 1),
        status: "running",
        startedAt: new Date().toISOString(),
        completedAt: null,
        exitCode: null,
        signal: null,
        diagnostic: null,
        failureTail: null
      };
      records.push(record);
      await task.start({ name: record.label, sequence: name, index });

      if (skipReason) {
        record.status = step.skipStatus || "skipped";
        if (!["blocked", "skipped"].includes(record.status)) {
          throw new Error("Skipped task status must be blocked or skipped.");
        }
        const safeSkipReason = redact(skipReason);
        record.diagnostic = safeSkipReason;
        record.completedAt = new Date().toISOString();
        await task.complete({ name: record.label, status: record.status, reason: safeSkipReason });
        write(stdout, "[" + record.status.toUpperCase() + "] " + record.label + " — " + safeSkipReason + "\n");
        continue;
      }

      write(stdout, "[RUN] " + record.label + "\n");
      const stepEnvironment = {
        ...(step.environment || environment),
        CW_PARENT_TASK_ID: task.taskId
      };
      let subprocessResult = null;
      let out = "";
      let err = "";
      try {
        subprocessResult = await execute(step.command, step.args || [], {
          cwd: workspaceRoot,
          env: stepEnvironment,
          encoding: "utf8",
          maxBuffer: 32 * 1024 * 1024,
          shell: Boolean(step.shell)
        });
        out = String(subprocessResult.stdout || "");
        err = String(subprocessResult.stderr || "");
        if (step.captureOutput !== false) {
          if (out) await task.output("stdout", out);
          if (err) await task.output("stderr", err);
        }
        if (typeof step.validate === "function") await step.validate({ result: subprocessResult, record, records });
        const diagnostic = diagnosticFor(subprocessResult);
        record.status = diagnostic ? "failed" : "passed";
        record.exitCode = subprocessResult.status ?? null;
        record.signal = subprocessResult.signal || null;
        record.diagnostic = diagnostic ? redact(diagnostic) : null;
        record.failureTail = diagnostic ? redact(tail(err) || tail(out)) : null;
      } catch (error) {
        const validationDiagnostic = error?.message || String(error);
        const processDiagnostic = subprocessResult ? diagnosticFor(subprocessResult) : null;
        record.status = "failed";
        record.exitCode = subprocessResult?.status ?? null;
        record.signal = subprocessResult?.signal || null;
        record.diagnostic = redact([
          validationDiagnostic,
          processDiagnostic && processDiagnostic !== validationDiagnostic ? processDiagnostic : null
        ].filter(Boolean).join("; "));
        record.failureTail = redact(tail(err) || tail(out) || tail(record.diagnostic));
      }
      record.completedAt = new Date().toISOString();
      if (record.status === "failed") {
        failure = record;
        await task.fail(new Error(record.diagnostic), { name: record.label, failureTail: record.failureTail });
      } else {
        await task.complete({ name: record.label, status: record.status });
      }
      if (record.status === "failed" && !continueOnError) break;
    }

    const summary = {
      name,
      status: failure ? "failure" : records.some(record => record.status === "blocked") ? "blocked" : "success",
      counts: {
        passed: records.filter(record => record.status === "passed").length,
        failed: records.filter(record => record.status === "failed").length,
        blocked: records.filter(record => record.status === "blocked").length,
        skipped: records.filter(record => record.status === "skipped").length
      },
      startedAt,
      completedAt: new Date().toISOString(),
      steps: records
    };
    if (summary.status === "failure") {
      await rootTask.fail(new Error(name + " failed."), { counts: summary.counts });
    } else {
      await rootTask.complete({ status: summary.status, counts: summary.counts });
    }
    write(stdout, "\n" + name + ": " + summary.status.toUpperCase() + "\n");
    for (const item of records) {
      write(stdout, (item.status === "passed" ? "PASS " : item.status === "failed" ? "FAIL " : item.status === "blocked" ? "BLOCKED " : "SKIP ") + item.label + "\n");
      if (item.diagnostic) write(stderr, "  " + item.diagnostic.split("\n")[0] + "\n");
      if (item.failureTail && item.failureTail !== item.diagnostic) write(stderr, "  last output:\n" + item.failureTail + "\n");
    }
    if (failure) write(stderr, "\n" + name + " stopped after a failed task.\n");
    return { success: summary.status === "success", summary, summaryFile: null };
  } catch (error) {
    await rootTask.fail(error, { name });
    throw error;
  }
}

