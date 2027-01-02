import { randomUUID } from "node:crypto";
import path from "node:path";
import { appendFile, readFile, rm, writeFile } from "node:fs/promises";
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
import { createPlatformEventBus, createPlatformTask } from "@creator-workspace/platform-foundation";
import { createPlatformObservability, createPlatformRedactor } from "@creator-workspace/platform-observability";
import { appendOperationEvent } from "./operation-journal.mjs";
import { runSteps } from "@creator-workspace/platform-orchestration";
import { startObservabilityViewer } from "@creator-workspace/tool-observability-viewer";


function deploymentUrls(result) {
  const candidates = [
    result?.deployment?.url,
    result?.data?.deployment?.url,
    ...(Array.isArray(result?.results)
      ? result.results
        .filter(item => item?.operation === "deploy")
        .map(item => item?.result?.data?.deployment?.url || item?.result?.deployment?.url)
      : [])
  ];
  const urls = new Set();
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" && !url.username && !url.password) urls.add(url.href);
    } catch {}
  }
  return [...urls];
}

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


export async function runCommandLifecycle({
  commandText, cwd, environment, outputDirectory, execute = spawnSync,
  write = (stream, value) => stream.write(value), stdout = process.stdout, stderr = process.stderr
}) {
  if (!environment.CW_RESULT_FILE) throw new Error("CW command result file is required.");
  const resultFile = path.resolve(cwd, environment.CW_RESULT_FILE);
  await rm(resultFile, { force: true });
  const redactor = createPlatformRedactor(environment);
  const cliPath = fileURLToPath(new URL("../bin/cw.mjs", import.meta.url));
  const restrictedEnvironment = createRestrictedSubprocessEnvironment(environment);
  const manager = await createPlatformObservability({
    workspaceRoot: cwd,
    outputDirectory: outputDirectory || environment.CW_OUTPUT_DIR || ".output",
    command: commandText,
    environment,
    metadata: { lifecycle: "prepare-execute-diagnostics" }
  });
  const preparationFailed = records =>
    records.find(record => record.id === "prepare")?.status !== "passed";
  let underlyingResult = null;
  let resultError = null;
  const validateUnderlyingResult = async () => {
    try {
      const data = JSON.parse(await readFile(resultFile, "utf8"));
      if (!data || typeof data !== "object" || Array.isArray(data) ||
          !Object.hasOwn(data, "status") || !["success", "failure"].includes(data.status)) {
        throw new Error("Underlying CW command result must be an object with status success or failure.");
      }
      underlyingResult = data;
      if (data.status !== "success") throw new Error("Underlying CW command reported failure.");
    } catch (error) {
      resultError = error?.message || String(error);
      throw error;
    }
  };

  let result;
  try {
    result = await runSteps({
      name: "command-lifecycle",
      workspaceRoot: cwd,
      environment,
      events: manager.events,
      taskId: manager.runId,
      execute,
      write,
      stdout,
      stderr,
      redactor,
      continueOnError: true,
      steps: [
        {
          id: "prepare",
          label: "Prepare requested CW command",
          command: process.execPath,
          args: [cliPath, "command", "prepare", "--text", commandText],
          environment: restrictedEnvironment
        },
        {
          id: "execute",
          label: "Execute requested CW command",
          command: process.execPath,
          args: [cliPath, "command", "execute", "--text", commandText],
          environment: {
            ...environment,
            CW_OUTPUT_DIR: environment.CW_OUTPUT_DIR || outputDirectory || ".output",
            CW_RUN_ID: manager.runId,
            CW_RUN_PATH: manager.runPath,
            CW_PARENT_TASK_ID: manager.runId
          },
          validate: validateUnderlyingResult,
          skipIf: preparationFailed,
          skipStatus: "blocked",
          captureOutput: false
        },
        {
          id: "diagnostics",
          label: "Verify command diagnostics",
          command: process.execPath,
          args: [
            cliPath, "diagnostics", "verify", "--directory",
            outputDirectory || environment.CW_OUTPUT_DIR || ".output",
            "--allow-active-run", manager.runId
          ],
          environment: restrictedEnvironment,
          skipIf: preparationFailed,
          skipStatus: "skipped"
        }
      ]
    });
  } catch (error) {
    await manager.finalize({ status: "failure", error });
    await manager.close();
    throw error;
  }

  const stepStatus = id => result.summary.steps.find(step => step.id === id)?.status;
  const outcomes = {
    prepare: stepStatus("prepare") === "passed" ? "success" : "failure",
    execute: stepStatus("execute") === "passed" ? "success" :
      stepStatus("execute") === "failed" ? "failure" : "skipped",
    diagnostics: stepStatus("diagnostics") === "passed" ? "success" :
      stepStatus("diagnostics") === "failed" ? "failure" : "skipped"
  };
  const status = Object.values(outcomes).some(value => value === "failure") ? "failure" : "success";
  const safeUnderlyingResult = redactor.value(underlyingResult);
  resultError = resultError ? redactor.text(resultError) : null;
  const urls = deploymentUrls(safeUnderlyingResult);
  const summary = [
    commandText + " completed with status " + status + ".",
    ...(underlyingResult?.scope && underlyingResult?.counts ? [
      "Validation: " + (underlyingResult.counts.passed || 0) + " passed, " +
      (underlyingResult.counts.failed || 0) + " failed, " + (underlyingResult.counts.blocked || 0) +
      " blocked, " + (underlyingResult.counts.skipped || 0) + " skipped."
    ] : []),
    ...urls.map(url => "Deployment URL: " + url)
  ];
  const envelope = {
    schemaVersion: 1,
    command: commandText,
    status,
    summary,
    data: safeUnderlyingResult,
    lifecycle: result.summary,
    ...(resultError ? { resultError } : {})
  };
  await writeFile(resultFile, JSON.stringify(envelope, null, 2) + "\n", { mode: 0o600 });
  const finalized = await manager.finalize({ status, result: envelope });
  await manager.close();

  if (environment.GITHUB_OUTPUT) {
    await appendFile(environment.GITHUB_OUTPUT,
      "prepare-outcome=" + outcomes.prepare + "\n" +
      "execute-outcome=" + outcomes.execute + "\n" +
      "diagnostics-outcome=" + outcomes.diagnostics + "\n");
  }
  if (status === "failure" || !finalized || manager.storageErrors.length) process.exitCode = 1;
  return outcomes;
}

async function createCommandEvents(parsed, workspaceRoot, environment) {
  const explicitOutputDirectory = parsed.options["output-dir"] || environment.CW_OUTPUT_DIR;
  const readOnlyCommand = (parsed.command === "validate" && parsed.mode === "plan") ||
    (["apps", "packages", "workspaces"].includes(parsed.command) && ["list", "resolve"].includes(parsed.mode));
  const outputDirectory = explicitOutputDirectory || (readOnlyCommand ? null : ".output");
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
        environment,
        runId: environment.CW_RUN_ID || undefined,
        runPath: environment.CW_RUN_PATH,
        attach: Boolean(environment.CW_RUN_ID && environment.CW_RUN_PATH)
      });
      const parent = environment.CW_PARENT_TASK_ID ? { taskId: environment.CW_PARENT_TASK_ID } : null;
      const task = createPlatformTask({
        events: manager.events,
        taskId: parent ? undefined : manager.runId,
        parent,
        source: "platform-cli"
      });
      await task.start({ command: [parsed.command, parsed.mode].filter(Boolean).join(" ") });
      return { events: task.events, manager, task, bus: manager.events };
    } catch (error) {
      throw new Error("Required command output capture could not be initialized: " + safeMessage(error));
    }
  }
  const events = createPlatformEventBus();
  const task = createPlatformTask({ events, source: "platform-cli" });
  await task.start({ command: [parsed.command, parsed.mode].filter(Boolean).join(" ") });
  return { events: task.events, manager: null, task, bus: events };
}

async function closeCommandEvents(context) {
  try {
    if (context.manager) {
      await context.manager.close();
      if (context.manager.storageErrors.length) { process.stderr.write("[cw] Required command diagnostics could not be persisted: " + context.manager.storageErrors.join("; ") + "\n"); process.exitCode = 1; }
    } else if (context.bus && !context.bus.closed) context.bus.close();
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
    if (parsed.command === "inspect") {
      const outputDirectory = parsed.options["output-dir"] || environment.CW_OUTPUT_DIR || ".output";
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
    if (parsed.command === "clean") {
      const result = await runCleanCommand({ workspaceRoot: cwd });
      await writeResult(resultFile, result, cwd);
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
        await context.task.complete({ status });
        await context.manager?.finalize({ status, result });
      } catch (error) {
        try { await context.task.fail(error); } catch {}
        try { await context.manager?.finalize({ status: "failure", error }); } catch {}
        throw error;
      } finally {
        await closeCommandEvents(context);
      }
      return;
    }
    if (parsed.command === "validate") {
      const context = await createCommandEvents(parsed, cwd, environment);
      const redactor = createPlatformRedactor(environment);
      const unsubscribe = context.events.subscribe(event =>
        renderPlatformEvent(event, parsed.options.json, redactor, Boolean(parsed.options["raw-output"])));
      try {
        const result = await runValidationCommand({
          mode: parsed.mode,
          options: parsed.options,
          workspaceRoot: cwd,
          environment,
          events: context.events
        });
        const status = result.status === "failure" ? "failure" : "success";
        await context.task.complete({ status });
        const safeResult = redactor.value(result);
        await context.manager?.finalize({ status, result: safeResult });
        await writeResult(resultFile, safeResult, cwd);
        if (parsed.mode === "plan") output(safeResult, parsed.options.json);
        else {
          outputValidationSummary(result, parsed.options.json, redactor);
          if (!parsed.options.json && context.manager) {
            process.stdout.write("Run artifacts: " + context.manager.directory + "\n");
          }
          if (status === "failure") process.exitCode = 1;
        }
      } catch (error) {
        try { await context.task.fail(error); } catch {}
        try { await context.manager?.finalize({ status: "failure", error }); } catch {}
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
        await context.task.complete({ status });
        await context.manager?.finalize({ status, result });
      } catch (error) {
        try { await context.task.fail(error); } catch {}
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
        await context.task.complete({ status });
        await context.manager?.finalize({ status, result });
      } catch (error) {
        try { await context.task.fail(error); } catch {}
        try { await context.manager?.finalize({ status: "failure", error }); } catch {}
        throw error;
      } finally {
        await closeCommandEvents(context);
      }
      return;
    }
    parsed = applyExecutionProfile(parsed, environment);
    const context = await createCommandEvents(parsed, cwd, environment);
    const redactor = createPlatformRedactor(environment);
      const unsubscribe = context.events.subscribe(event => renderPlatformEvent(event, parsed.options.json, redactor));
    try {
      const result = await runOperationCommand({
        parsed,
        workspaceRoot: cwd,
        environment,
        state,
        events: context.events,
        outputManager: context.manager
      });
      const status = result?.status === "failure" ? "failure" : "success";
      if (status === "failure") {
        await context.task.fail(new Error("Operation reported failure."), { status });
        process.exitCode = 1;
      } else {
        await context.task.complete({ status });
      }
      await context.manager?.finalize({ status, result });
    } catch (error) {
      try { await context.task.fail(error); } catch {}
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
