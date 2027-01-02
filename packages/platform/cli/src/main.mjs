import { randomUUID } from "node:crypto";
import { appendFile, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRestrictedSubprocessEnvironment } from "./subprocess-environment.mjs";
import { fileURLToPath } from "node:url";
import { discoverApplications, resolveApplication } from "@creator-workspace/platform-registry";
import { parseArguments } from "./cli.mjs";
import { parseCommandInvocation, parseCommandText } from "./command-text.mjs";
import { loadEnvironment } from "./environment.mjs";
import { runValidationCommand } from "./commands/validation.mjs";
import { runApplicationsCommand } from "./commands/applications.mjs";
import { runPackagesCommand } from "./commands/packages.mjs";
import { runDiagnosticsCommand } from "./commands/diagnostics.mjs";
import { runWorkspacesCommand } from "./commands/workspaces.mjs";
import { runCleanCommand } from "./commands/clean.mjs";
import { runOperationCommand } from "./commands/operations.mjs";
import {
  output, outputValidationSummary, relative, safeMessage, writeResult, renderPlatformEvent
} from "./runtime.mjs";
import { createOperationResult } from "@creator-workspace/platform-contracts";
import { createPlatformEventBus } from "@creator-workspace/platform-foundation";
import { createPlatformObservability, createPlatformRedactor } from "@creator-workspace/platform-observability";
import { appendOperationEvent } from "./operation-journal.mjs";


function shouldLoadEnvironment(parsed, baseEnvironment) {
  if (parsed.options["env-file"] || parsed.options["env-file-if-present"] || baseEnvironment.CW_ENV_FILE) {
    return true;
  }
  if (baseEnvironment.CW_SKIP_DEFAULT_ENV_FILE === "1") return false;
  if (parsed.command === "validate" && parsed.mode === "plan") return false;
  return ["build", "test", "test:live", "deploy", "migrate", "workflow", "validate"].includes(parsed.command);
}

async function commandEnvironment(parsed, cwd, baseEnvironment) {
  return shouldLoadEnvironment(parsed, baseEnvironment)
    ? loadEnvironment({
      envFile: parsed.options["env-file"],
      envFileIfPresent: parsed.options["env-file-if-present"],
      cwd,
      baseEnvironment
    })
    : baseEnvironment;
}

function normalizeCommandArguments(commandText, environment) {
  const args = [...parseCommandText(commandText)];
  let parsed = parseArguments(args);
  if (!["build", "test", "test:live", "deploy", "migrate", "workflow", "validate", "apps", "packages", "workspaces"].includes(parsed.command)) {
    throw new Error("Unsupported command for the GitHub command adapter.");
  }
  if (parsed.options["result-file"]) {
    throw new Error("--result-file is managed by the GitHub command adapter.");
  }
  const profile = environment.CW_EXECUTION_PROFILE;
  if (profile && !["preview", "production"].includes(profile)) {
    throw new Error("CW_EXECUTION_PROFILE must be preview or production.");
  }
  if (profile && ["test:live", "deploy", "migrate", "workflow"].includes(parsed.command)) {
    if (parsed.options.profile && parsed.options.profile !== profile) {
      throw new Error("--profile " + parsed.options.profile + " conflicts with the selected " + profile + " execution environment.");
    }
    if (!parsed.options.profile) args.push("--profile", profile);
  }
  parsed = parseArguments(args);
  return { args, parsed };
}

function applyExecutionProfile(parsed, environment) {
  if (!["test:live", "deploy", "migrate", "workflow"].includes(parsed.command)) return parsed;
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
      path: relative(workspaceRoot, application.root),
      workspace: application.workspacePath
    }))
  };
  output(value, true);
}


export async function runCommandLifecycle({ commandText, cwd, environment, outputDirectory, execute = spawnSync }) {
  const cliPath = fileURLToPath(new URL("../bin/cw.mjs", import.meta.url));
  const restrictedEnvironment = createRestrictedSubprocessEnvironment(environment);
  const invoke = (args, env = restrictedEnvironment) => {
    try {
      const result = execute(process.execPath, [cliPath, ...args], {
        cwd,
        env,
        stdio: "inherit"
      });
      if (result.error) throw result.error;
      return result.status === 0 ? "success" : "failure";
    } catch (error) {
      process.stderr.write("[cw] " + safeMessage(error) + "\n");
      return "failure";
    }
  };
  const outcomes = { prepare: "failure", execute: "skipped", diagnostics: "skipped" };
  if (environment.CW_RESULT_FILE) {
    await rm(path.resolve(cwd, environment.CW_RESULT_FILE), { force: true });
  }
  outcomes.prepare = invoke(["command", "prepare", "--text", commandText]);
  if (outcomes.prepare === "success") {
    const executionEnvironment = {
      ...environment,
      CW_OUTPUT_DIR: environment.CW_OUTPUT_DIR || outputDirectory
    };
    outcomes.execute = invoke(["command", "execute", "--text", commandText], executionEnvironment);
    const diagnosticsArgs = ["diagnostics", "verify", "--directory", outputDirectory];
    if (environment.CW_DIAGNOSTICS_REPORT) {
      diagnosticsArgs.push("--report", environment.CW_DIAGNOSTICS_REPORT);
    }
    outcomes.diagnostics = invoke(diagnosticsArgs);
  }

  let data = null;
  let resultError = null;
  if (environment.CW_RESULT_FILE) {
    try {
      data = JSON.parse(await readFile(environment.CW_RESULT_FILE, "utf8"));
      if (!data || typeof data !== "object" || Array.isArray(data) ||
          !["success", "failure"].includes(data.status)) {
        throw new Error("Command result must be an object with a success or failure status.");
      }
      if (data.status === "failure") outcomes.execute = "failure";
    } catch (error) {
      data = null;
      resultError = "Command result is missing or invalid: " + safeMessage(error);
      outcomes.execute = "failure";
    }
  } else if (outcomes.execute === "success") {
    resultError = "Command result file was not configured.";
    outcomes.execute = "failure";
  }

  const deploymentCandidates = [
    data?.deployment?.url,
    data?.data?.deployment?.url,
    ...(Array.isArray(data?.results)
      ? data.results
        .filter(item => item?.operation === "deploy")
        .map(item => item?.result?.data?.deployment?.url || item?.result?.deployment?.url)
      : [])
  ];
  const urls = new Set();
  for (const candidate of deploymentCandidates) {
    if (typeof candidate !== "string") continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" && !url.username && !url.password) urls.add(url.href);
    } catch {}
  }
  const status = outcomes.prepare === "success" && outcomes.execute === "success"
    ? "success"
    : "failure";
  const summary = [
    commandText + " completed with status " + status + ".",
    ...(resultError ? [resultError] : []),
    ...(data?.scope && data?.counts ? [
      "Validation: " + (data.counts.passed || 0) + " passed, " +
      (data.counts.failed || 0) + " failed, " + (data.counts.blocked || 0) +
      " blocked, " + (data.counts.skipped || 0) + " skipped."
    ] : []),
    ...[...urls].map(url => "Deployment URL: " + url)
  ];
  if (environment.CW_RESULT_FILE) {
    const result = {
      schemaVersion: 1,
      command: commandText,
      status,
      summary,
      data: data || (resultError ? { status: "failure", diagnostic: resultError } : null),
      lifecycle: outcomes
    };
    await writeFile(environment.CW_RESULT_FILE, JSON.stringify(result, null, 2) + "\n", { mode: 0o600 });
  }
  if (status === "failure") process.exitCode = 1;
  return outcomes;
}

async function createCommandEvents(parsed, workspaceRoot, environment) {
  const redactor = createPlatformRedactor(environment);
  const outputDirectory = parsed.options["output-dir"] || environment.CW_OUTPUT_DIR ||
    (parsed.command === "validate" ? ".output" : undefined);
  if (outputDirectory) {
    try {
      const manager = await createPlatformObservability({
        workspaceRoot,
        outputDirectory,
        command: [parsed.command, parsed.mode].filter(Boolean).join(" "),
        metadata: {
          applicationId: parsed.options.app || null,
          profile: parsed.options.profile || null,
          sourceCommit: environment.SOURCE_COMMIT || null
        },
        environment
      });
      return { events: manager.events, manager, redactor };
    } catch (error) {
      throw new Error("Required command output capture could not be initialized: " + safeMessage(error));
    }
  }
  return { events: createPlatformEventBus(), manager: null, redactor };
}

async function closeCommandEvents(context) {
  try {
    if (context.manager) {
      await context.manager.close();
      if (context.manager.storageErrors.length) { process.stderr.write("[cw] Required command diagnostics could not be persisted: " + context.manager.storageErrors.join("; ") + "\n"); process.exitCode = 1; }
    } else context.events.close();
  } catch (error) { process.stderr.write("[cw] Command diagnostics cleanup failed: " + safeMessage(error) + "\n"); process.exitCode = 1; }
}

export async function runCli(
  argv = process.argv.slice(2),
  { cwd = process.cwd(), environment: baseEnvironment = process.env } = {}
) {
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
  let resultFile;
  try {
    if (argv[0] === "command") {
      const invocation = parseCommandInvocation(argv.slice(1));
      const preliminary = parseArguments(parseCommandText(invocation.text));
      const environment = await commandEnvironment(preliminary, cwd, baseEnvironment);
      const normalized = normalizeCommandArguments(invocation.text, environment);
      if (invocation.mode === "prepare") {
        await prepareCommand({ parsed: normalized.parsed, workspaceRoot: cwd });
        return;
      }
      if (invocation.mode === "run") {
        await runCommandLifecycle({
          commandText: invocation.text,
          cwd,
          environment,
          outputDirectory: normalized.parsed.options["output-dir"] || environment.CW_OUTPUT_DIR || ".output"
        });
        return;
      }
      argv = normalized.args;
      if (environment.CW_RESULT_FILE) argv.push("--result-file", environment.CW_RESULT_FILE);
    }
    parsed = parseArguments(argv);
    state.applicationDirectory = cwd;
    const environment = await commandEnvironment(parsed, cwd, baseEnvironment);
    resultFile = parsed.options["result-file"] || environment.CW_RESULT_FILE;
    if (resultFile && !parsed.options["result-file"]) parsed = { ...parsed, options: { ...parsed.options, "result-file": resultFile } };
    if (parsed.command === "clean") {
      const result = await runCleanCommand({ workspaceRoot: cwd });
      await writeResult(resultFile, { status: "success", ...result }, cwd);
      return;
    }
    if (parsed.command === "diagnostics") {
      const result = await runDiagnosticsCommand({ options: parsed.options });
      await writeResult(resultFile, result, cwd);
      return;
    }
    if (parsed.command === "workspaces") {
      const context = await createCommandEvents(parsed, cwd, environment);
      try {
        const result = await runWorkspacesCommand({ parsed, workspaceRoot: cwd, environment });
        const status = Array.isArray(result) && result.length === 0 ? "failure" : "success";
        await writeResult(resultFile, { status, result }, cwd);
        await context.manager?.finalize({ status, result });
      } catch (error) {
        try { await context.manager?.finalize({ status: "failure", error }); } catch {}
        throw error;
      } finally {
        await closeCommandEvents(context);
      }
      return;
    }
    if (parsed.command === "validate") {
      const context = await createCommandEvents(parsed, cwd, environment);
      const unsubscribe = context.events.subscribe(event => renderPlatformEvent(event, parsed.options.json, context.redactor));
      try {
        const result = await runValidationCommand({
          mode: parsed.mode,
          options: parsed.options,
          workspaceRoot: cwd,
          environment,
          events: context.events
        });
        const status = result.status === "failure" ? "failure" : "success";
        const safeResult = context.redactor.value(result);
        await context.manager?.finalize({ status, result: safeResult });
        await writeResult(resultFile, safeResult, cwd);
        if (parsed.mode === "plan") output(safeResult, parsed.options.json);
        else {
          outputValidationSummary(safeResult, parsed.options.json, context.redactor);
          if (status === "failure") process.exitCode = 1;
        }
      } catch (error) {
        try { try { await context.manager?.finalize({ status: "failure", error }); } catch {} } catch {}
        throw error;
      } finally {
        unsubscribe();
        await closeCommandEvents(context);
      }
      return;
    }
    if (parsed.command === "packages") {
      const context = await createCommandEvents(parsed, cwd, environment);
      try {
        const result = await runPackagesCommand({ parsed, workspaceRoot: cwd });
        const status = Array.isArray(result) && result.length === 0 ? "failure" : "success";
        await writeResult(resultFile, { status, result }, cwd);
        await context.manager?.finalize({ status, result });
      } catch (error) {
        try { await context.manager?.finalize({ status: "failure", error }); } catch {}
        throw error;
      } finally {
        await closeCommandEvents(context);
      }
      return;
    }
    if (parsed.command === "apps") {
      const context = await createCommandEvents(parsed, cwd, environment);
      try {
        const result = await runApplicationsCommand({ parsed, workspaceRoot: cwd });
        const status = Array.isArray(result) && result.length === 0 ? "failure" : "success";
        await writeResult(resultFile, { status, result }, cwd);
        await context.manager?.finalize({ status, result });
      } catch (error) {
        try { await context.manager?.finalize({ status: "failure", error }); } catch {}
        throw error;
      } finally {
        await closeCommandEvents(context);
      }
      return;
    }
    parsed = applyExecutionProfile(parsed, environment);
    const context = await createCommandEvents(parsed, cwd, environment);
    const unsubscribe = context.events.subscribe(event => renderPlatformEvent(event, parsed.options.json, context.redactor));
    try {
      const result = await runOperationCommand({
        parsed,
        workspaceRoot: cwd,
        environment,
        state,
        events: context.events,
        outputManager: context.manager
      });
      await writeResult(resultFile, result, cwd);
      await context.manager?.finalize({ status: result.status || "success", result });
      if (result.status === "failure") process.exitCode = 1;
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
    if ((parsed?.options?.["result-file"] || resultFile) && state.operation) {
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
      try { await writeResult(resultFile || parsed.options["result-file"], failure, cwd); } catch {}
    }
    process.exitCode = 1;
  }
}
