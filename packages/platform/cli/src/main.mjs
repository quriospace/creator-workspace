import path from "node:path";
import { randomUUID } from "node:crypto";
import { parseArguments } from "./cli.mjs";
import { loadEnvironment } from "./environment.mjs";
import { runValidationCommand } from "./commands/validation.mjs";
import { runApplicationsCommand } from "./commands/applications.mjs";
import { runOperationCommand } from "./commands/operations.mjs";
import { safeMessage, writeResult } from "./runtime.mjs";
import { appendOperationEvent, createOperationResult } from "@creator-workspace/platform-contracts";

export async function runCli(argv = process.argv.slice(2), { cwd = process.cwd(), environment: baseEnvironment = process.env } = {}) {
  const startedAt = new Date().toISOString();
  const state = {
    operation: null,
    applicationDirectory: cwd,
    profile: null,
    sourceCommit: baseEnvironment.SOURCE_COMMIT || null,
    activeJournalPath: null,
    activeOperationId: null,
    activeApplicationId: null
  };
  let parsed;
  try {
    parsed = parseArguments(argv);
    if (parsed.command === "validate") {
      await runValidationCommand({ options: parsed.options, workspaceRoot: cwd });
      return;
    }
    if (parsed.command === "apps") {
      await runApplicationsCommand({ parsed, workspaceRoot: cwd });
      return;
    }
    const environment = await loadEnvironment({
      envFile: parsed.options["env-file"],
      cwd,
      baseEnvironment
    });
    await runOperationCommand({ parsed, workspaceRoot: cwd, environment, state });
  } catch (error) {
    const message = safeMessage(error);
    if (state.activeJournalPath && state.activeOperationId) {
      try {
        await appendOperationEvent(state.activeJournalPath, {
          operationId: state.activeOperationId,
          operation: state.operation,
          applicationId: state.activeApplicationId || "unknown",
          profile: state.profile,
          sourceCommit: state.sourceCommit,
          status: "failure",
          diagnostic: message
        });
      } catch {}
    }
    process.stderr.write("[cw] " + message + "\\n");
    if (parsed?.options?.["result-file"] && state.operation) {
      const failure = createOperationResult({
        operationId: randomUUID(),
        operation: state.operation,
        application: {
          id: state.activeApplicationId ||
            path.basename(state.applicationDirectory).replace(/[^a-z0-9-]/g, "") || "unknown"
        },
        profile: ["preview", "production"].includes(state.profile) ? state.profile : null,
        sourceCommit: state.sourceCommit,
        status: "failure",
        startedAt,
        diagnostics: [{
          code: error?.code || "OPERATION_FAILED",
          message,
          severity: "error",
          retryable: Boolean(error?.retryable)
        }]
      });
      try { await writeResult(parsed.options["result-file"], failure); } catch {}
    }
    process.exitCode = 1;
  }
}
