import path from "node:path";
import { randomUUID } from "node:crypto";
import { discoverApplications, resolveApplication, resolveTool } from "@creator-workspace/platform-registry";
import { parseArguments } from "./cli.mjs";
import { parseCommandInvocation, parseCommandText } from "./command-text.mjs";
import { loadEnvironment } from "./environment.mjs";
import { runValidationCommand } from "./commands/validation.mjs";
import { runApplicationsCommand } from "./commands/applications.mjs";
import { runOperationCommand } from "./commands/operations.mjs";
import { runToolsCommand } from "./commands/tools.mjs";
import { output, outputValidationSummary, relative, safeMessage, writeResult, renderPlatformEvent } from "./runtime.mjs";
import { createOperationResult, createPlatformEventBus } from "@creator-workspace/platform-contracts";
import { createPlatformObservability } from "@creator-workspace/platform-observability";
import { startObservabilityViewer } from "@creator-workspace/tool-observability-viewer";
import { appendOperationEvent } from "./operation-journal.mjs";

function normalizeCommandArguments(commandText, environment) {
  const args = [...parseCommandText(commandText)];
  let parsed = parseArguments(args);
  if (!["build", "test", "test:live", "deploy", "migrate", "workflow", "validate", "apps", "tools"].includes(parsed.command)) {
    throw new Error("Unsupported command for the GitHub command adapter.");
  }
  if (parsed.options["result-file"]) throw new Error("--result-file is managed by the GitHub command adapter.");
  const profile = environment.CW_EXECUTION_PROFILE;
  if (profile && !["preview", "production"].includes(profile)) {
    throw new Error("CW_EXECUTION_PROFILE must be preview or production.");
  }
  if (profile && (["test:live", "deploy", "migrate", "workflow"].includes(parsed.command) || (parsed.command === "tools" && parsed.mode === "deploy"))) {
    if (parsed.options.profile && parsed.options.profile !== profile) {
      throw new Error("--profile " + parsed.options.profile + " conflicts with the selected " + profile + " execution environment.");
    }
    if (!parsed.options.profile) args.push("--profile", profile);
  }
  parsed = parseArguments(args);
  return { args, parsed };
}

function applyExecutionProfile(parsed, environment) {
  if (!(["test:live", "deploy", "migrate", "workflow"].includes(parsed.command) || (parsed.command === "tools" && parsed.mode === "deploy"))) return parsed;
  const selected = environment.CW_EXECUTION_PROFILE;
  if (!selected) return parsed;
  if (!["preview", "production"].includes(selected)) {
    throw new Error("CW_EXECUTION_PROFILE must be preview or production.");
  }
  if (parsed.options.profile && parsed.options.profile !== selected) {
    throw new Error("--profile " + parsed.options.profile + " conflicts with the selected " + selected + " execution environment.");
  }
  return parsed.options.profile
    ? parsed
    : { ...parsed, options: { ...parsed.options, profile: selected } };
}

async function prepareCommand({ parsed, workspaceRoot }) {
  if (parsed.command === "tools") {
    if (parsed.mode !== "list") await resolveTool({ workspaceRoot, selector: parsed.options.tool });
    output({ command: "tools", mode: parsed.mode, tool: parsed.options.tool || null }, true);
    return;
  }
  let applications = [];
  if (parsed.options.app) {
    const application = await resolveApplication({ workspaceRoot, selector: parsed.options.app });
    if ((parsed.command === "migrate" || (parsed.command === "workflow" && parsed.mode.startsWith("migrate:"))) &&
        !application.contract.migrations) throw new Error("Selected application does not declare database migrations.");
    applications = [application];
  } else if (parsed.options.all) {
    applications = await discoverApplications({ workspaceRoot });
    if (!applications.length) throw new Error("No applications were discovered for --all.");
  } else if (["build", "test", "test:live", "deploy", "migrate", "workflow"].includes(parsed.command)) {
    const application = await resolveApplication({ workspaceRoot });
    if ((parsed.command === "migrate" || (parsed.command === "workflow" && parsed.mode.startsWith("migrate:"))) &&
        !application.contract.migrations) throw new Error("Selected application does not declare database migrations.");
    applications = [application];
  }
  const value = {
    command: parsed.command,
    mode: parsed.mode || null,
    applications: applications.map(application => ({
      id: application.application.id,
      name: application.application.name,
      path: relative(workspaceRoot, application.root)
    }))
  };
  output(value, true);
}

async function createCommandEvents(parsed, workspaceRoot, environment) {
  const outputDirectory = parsed.options["output-dir"] || environment.CW_OUTPUT_DIR;
  if (outputDirectory) {
    try {
      const manager = await createPlatformObservability({
        workspaceRoot,
        outputDirectory,
        command: [parsed.command, parsed.mode].filter(Boolean).join(" "),
        metadata: {
          applicationId: parsed.options.app || null,
          toolId: parsed.options.tool || null,
          profile: parsed.options.profile || null,
          sourceCommit: environment.SOURCE_COMMIT || null
        },
        environment
      });
      return { events: manager.events, manager };
    } catch (error) {
      throw new Error("Required command output capture could not be initialized: " + safeMessage(error));
    }
  }
  return { events: createPlatformEventBus(), manager: null };
}

async function closeCommandEvents(context) {
  try {
    if (context.manager) {
      await context.manager.close();
      if (context.manager.storageErrors.length) { process.stderr.write("[cw] Required command diagnostics could not be persisted: " + context.manager.storageErrors.join("; ") + "\n"); process.exitCode = 1; }
    } else context.events.close();
  } catch (error) { process.stderr.write("[cw] Command diagnostics cleanup failed: " + safeMessage(error) + "\n"); process.exitCode = 1; }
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
      const preliminary = parseArguments(parseCommandText(invocation.text));
      const commandEnvironment = await loadEnvironment({
        envFile: preliminary.options["env-file"],
        cwd,
        baseEnvironment
      });
      const normalized = normalizeCommandArguments(invocation.text, commandEnvironment);
      if (invocation.mode === "prepare") {
        await prepareCommand({ parsed: normalized.parsed, workspaceRoot: cwd });
        return;
      }
      argv = normalized.args;
      if (baseEnvironment.CW_RESULT_FILE && normalized.parsed.command !== "apps") {
        argv.push("--result-file", baseEnvironment.CW_RESULT_FILE);
      }
    }
    parsed = parseArguments(argv);
    if (parsed.command === "inspect") {
      const outputDirectory = parsed.options["output-dir"] || baseEnvironment.CW_OUTPUT_DIR || ".output";
      const port = parsed.options.port === undefined ? 4173 : Number(parsed.options.port);
      const viewer = await startObservabilityViewer({ workspaceRoot: cwd, outputDirectory, port });
      process.stdout.write("Observability inspector: " + viewer.url + "\nPress Ctrl+C to stop.\n");
      await new Promise(resolve => {
        let stopping = false;
        const stop = async () => {
          if (stopping) return;
          stopping = true;
          process.off("SIGINT", stop);
          process.off("SIGTERM", stop);
          try { await viewer.close(); } finally { resolve(); }
        };
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
      });
      return;
    }
    if (parsed.command === "tools") {
      const environment = await loadEnvironment({
        envFile: parsed.options["env-file"],
        cwd,
        baseEnvironment
      });
      parsed = applyExecutionProfile(parsed, environment);
      const context = await createCommandEvents(parsed, cwd, environment);
      const unsubscribe = context.events.subscribe(event => renderPlatformEvent(event, parsed.options.json));
      try {
        const result = await runToolsCommand({
          parsed, workspaceRoot: cwd, environment, state,
          events: context.events, outputManager: context.manager
        });
        await context.manager?.finalize({ status: "success", result });
      } catch (error) {
        try { await context.manager?.finalize({ status: "failure", error }); } catch {}
        throw error;
      } finally {
        unsubscribe();
        await closeCommandEvents(context);
      }
      return;
    }
    if (parsed.command === "validate") {
      const environment = await loadEnvironment({
        envFile: parsed.options["env-file"],
        cwd,
        baseEnvironment
      });
      const context = await createCommandEvents(parsed, cwd, environment);
      const unsubscribe = context.events.subscribe(event => renderPlatformEvent(event, parsed.options.json));
      try {
        const result = await runValidationCommand({
          options: parsed.options,
          workspaceRoot: cwd,
          environment,
          events: context.events
        });
        await context.manager?.finalize({ status: "success", result });
        await writeResult(parsed.options["result-file"], result);
        outputValidationSummary(result, parsed.options.json);
      } catch (error) {
        try { try { await context.manager?.finalize({ status: "failure", error }); } catch {} } catch {}
        throw error;
      } finally {
        unsubscribe();
        await closeCommandEvents(context);
      }
      return;
    }
    if (parsed.command === "apps") {
      const context = await createCommandEvents(parsed, cwd, baseEnvironment);
      try {
        const result = await runApplicationsCommand({ parsed, workspaceRoot: cwd });
        await context.manager?.finalize({
          status: Array.isArray(result) && result.length === 0 ? "failure" : "success",
          result
        });
      } catch (error) {
        try { await context.manager?.finalize({ status: "failure", error }); } catch {}
        throw error;
      } finally {
        await closeCommandEvents(context);
      }
      return;
    }
    const environment = await loadEnvironment({
      envFile: parsed.options["env-file"],
      cwd,
      baseEnvironment
    });
    parsed = applyExecutionProfile(parsed, environment);
    const context = await createCommandEvents(parsed, cwd, environment);
    const unsubscribe = context.events.subscribe(event => renderPlatformEvent(event, parsed.options.json));
    try {
      const result = await runOperationCommand({
        parsed,
        workspaceRoot: cwd,
        environment,
        state,
        events: context.events,
        outputManager: context.manager
      });
      await context.manager?.finalize({ status: "success", result });
    } catch (error) {
      try { await context.manager?.finalize({ status: "failure", error }); } catch {}
      throw error;
    } finally {
      unsubscribe();
      await closeCommandEvents(context);
    }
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
