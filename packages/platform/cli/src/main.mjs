import path from "node:path";
import { appendFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolveApplication } from "@creator-workspace/platform-registry";
import { parseArguments } from "./cli.mjs";
import { parseCommandInvocation, parseCommandText } from "./command-text.mjs";
import { loadEnvironment } from "./environment.mjs";
import { runValidationCommand } from "./commands/validation.mjs";
import { runApplicationsCommand } from "./commands/applications.mjs";
import { runOperationCommand } from "./commands/operations.mjs";
import { output, relative, safeMessage, writeResult } from "./runtime.mjs";
import { appendOperationEvent, createOperationResult } from "@creator-workspace/platform-contracts";


function normalizeCommandArguments(commandText, baseEnvironment) {
  const args = [...parseCommandText(commandText)];
  let parsed = parseArguments(args);
  if (!["build", "test", "test:live", "deploy", "migrate", "workflow"].includes(parsed.command)) {
    throw new Error("The GitHub command adapter supports application operations only.");
  }
  if (parsed.options.all) throw new Error("The GitHub command adapter requires one selected application.");
  if (parsed.options["result-file"]) throw new Error("--result-file is managed by the GitHub command adapter.");
  const profile = baseEnvironment.CW_EXECUTION_PROFILE;
  if (!["preview", "production"].includes(profile)) throw new Error("CW_EXECUTION_PROFILE must be preview or production.");
  if (["test:live", "deploy", "migrate", "workflow"].includes(parsed.command)) {
    if (parsed.options.profile && parsed.options.profile !== profile) {
      throw new Error("The requested profile does not match the GitHub Environment selected for this command.");
    }
    if (!parsed.options.profile) args.push("--profile", profile);
  }
  parsed = parseArguments(args);
  return { args, parsed };
}

async function prepareCommand({ parsed, workspaceRoot }) {
  const application = await resolveApplication({ workspaceRoot, selector: parsed.options.app });
  if ((parsed.command === "migrate" || (parsed.command === "workflow" && parsed.mode.startsWith("migrate:"))) &&
      !application.contract.migrations) throw new Error("Selected application does not declare database migrations.");
  const value = {
    command: parsed.command,
    mode: parsed.mode || null,
    application: {
      id: application.application.id,
      name: application.application.name,
      path: relative(workspaceRoot, application.root)
    }
  };
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, "app_id=" + value.application.id + "\napp_path=" + value.application.path + "\n");
  }
  output(value, true);
}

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
    if (argv[0] === "command") {
      const invocation = parseCommandInvocation(argv.slice(1));
      const normalized = normalizeCommandArguments(invocation.text, baseEnvironment);
      if (invocation.mode === "prepare") {
        await prepareCommand({ parsed: normalized.parsed, workspaceRoot: cwd });
        return;
      }
      argv = normalized.args;
      if (baseEnvironment.CW_RESULT_FILE) argv.push("--result-file", baseEnvironment.CW_RESULT_FILE);
    }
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
    process.stderr.write("[cw] " + message + "\n");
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
