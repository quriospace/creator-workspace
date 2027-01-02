import path from "node:path";
import { randomUUID } from "node:crypto";
import { discoverApplications, resolveApplication } from "@creator-workspace/platform-registry";
import { runApplicationWorkflow } from "@creator-workspace/platform-orchestration";
import { buildApplication } from "@creator-workspace/platform-build";
import { deployApplication } from "@creator-workspace/platform-deployment";
import { runLocalValidation, runLiveValidation } from "@creator-workspace/platform-validation";
import { resolveSourceCommit } from "@creator-workspace/platform-foundation";
import { runMigrations } from "@creator-workspace/platform-migrations";
import { appendOperationEvent } from "../operation-journal.mjs";
import { output, outputOperationSummary, safeMessage, writeResult } from "../runtime.mjs";

async function recordOperationEvent({
  application, operation, operationId, phase, result, error,
  profile, sourceCommit, environment, state
}) {
  const journalPath = environment.CW_OPERATION_JOURNAL ||
    path.join(application.root, ".creator-workspace", "operations.jsonl");
  state.applicationDirectory = application.root;
  state.activeJournalPath = journalPath;
  state.activeOperationId = operationId;
  state.activeApplicationId = application.application.id;
  const status = phase === "completed" ? result.status :
    phase === "failed" ? "failure" : "started";
  await appendOperationEvent(journalPath, {
    operationId,
    operation,
    applicationId: application.application.id,
    profile,
    sourceCommit,
    status,
    ...(phase === "completed" && result.completedAt ? { completedAt: result.completedAt } : {}),
    ...(error ? { diagnostic: safeMessage(error) } : {})
  });
  if (phase === "completed" || phase === "failed") state.activeOperationId = null;
}

export function resolveArtifactDirectory(applicationRoot, artifact) {
  return artifact ? path.resolve(applicationRoot, artifact) : undefined;
}

async function runJournaledOperation({
  application, operation, profile, sourceCommit, environment, state, execute, outputManager, events
}) {
  const operationId = randomUUID();
  const task = typeof events?.child === "function" ? events.child({ source: "platform-cli-operation" }) : null;
  await task?.start({ name: operation, applicationId: application.application.id });
  const event = (phase, result, error) => recordOperationEvent({
    application, operation, operationId, phase, result, error,
    profile, sourceCommit, environment, state
  });
  await event("started");
  try {
    const result = await execute(operationId, task?.events || events);
    await outputManager?.writeTaskResult(task?.taskId || "operation-" + operationId, result);
    await event("completed", result);
    if (result.status === "failure") {
      await task?.fail(new Error(result.diagnostic || "Operation reported failure."), { operationId });
    } else {
      await task?.complete({ status: result.status || "success", operationId });
    }
    return result;
  } catch (error) {
    try {
      await outputManager?.writeTaskResult(task?.taskId || "operation-" + operationId, {
        operation,
        status: "failure",
        diagnostic: safeMessage(error)
      });
    } catch {}
    try { await event("failed", undefined, error); } catch {}
    try { await task?.fail(error, { operationId }); } catch {}
    throw error;
  }
}

export async function runOperationCommand({ parsed, workspaceRoot, environment, state, events, outputManager }) {
  let sourceCommit = null;
  const profile = parsed.options.profile || null;
  state.sourceCommit = sourceCommit;
  state.profile = profile;

  if (parsed.command === "workflow") {
    const workflow = parsed.mode.startsWith("migrate:") ? "migrate" : parsed.mode;
    const migrationOperation = parsed.mode.startsWith("migrate:") ?
      parsed.mode.slice("migrate:".length) : undefined;
    state.operation = workflow === "deploy" ? "deploy" : "migrate:" + migrationOperation;
    const stage = parsed.options.stage || "all";
    const result = await runApplicationWorkflow({
      workflow,
      operation: migrationOperation,
      stage,
      dryRun: Boolean(parsed.options["dry-run"]),
      workspaceRoot,
      selector: parsed.options.app,
      profile,
      artifactDirectory: parsed.options.artifact || undefined,
      environment,
      sourceCommit,
      events,
      onEvent: async event => {
        await recordOperationEvent({
          application: event.application,
          operation: event.operation,
          operationId: event.operationId,
          phase: event.phase,
          result: event.result,
          error: event.error,
          profile,
          sourceCommit: event.sourceCommit ?? sourceCommit,
          environment,
          state
        });
        if (event.sourceCommit) state.sourceCommit = event.sourceCommit;
        if (event.phase === "completed") {
          await outputManager?.writeTaskResult(event.taskId || "operation-" + event.operationId, event.result);
        }
      }
    });
    const last = result.results[result.results.length - 1];
    const resultValue = workflow === "deploy" && stage === "deploy" && last ? last.result : result;
    await writeResult(parsed.options["result-file"], resultValue, workspaceRoot);
    outputOperationSummary(result, parsed.options.json);
    return result;
  }

  const handlers = {
    build: buildApplication,
    test: runLocalValidation,
    "test:live": runLiveValidation,
    deploy: deployApplication,
    migrate: runMigrations
  };
  state.operation = parsed.command === "migrate" ? "migrate:" + parsed.mode : parsed.command;

  if (parsed.options.all) {
    const applications = await discoverApplications({ workspaceRoot });
    if (!applications.length) throw new Error("No applications were discovered for --all.");
    const results = [];
    for (const app of applications) {
      const appSourceCommit = resolveSourceCommit({ applicationRoot: app.root, environment });
      state.sourceCommit = appSourceCommit;
      const result = await runJournaledOperation({
        application: app,
        operation: state.operation,
        profile,
        sourceCommit: appSourceCommit,
        environment,
        state,
        outputManager,
        events,
        execute: (operationId, operationEvents) => handlers[parsed.command]({
          applicationDirectory: app.root,
          applicationId: app.application.id,
          workspaceRoot,
          artifactDirectory: app.artifactDirectory,
          profile,
          environment,
          sourceCommit: appSourceCommit,
          operationId,
          events: operationEvents
        })
      });
      results.push(result);
    }
    const aggregate = {
      operation: state.operation,
      status: results.some(result => result.status === "failure") ? "failure" : "success",
      applications: applications.map(app => ({
        id: app.application.id,
        name: app.application.name,
        workspace: app.workspacePath
      })),
      results
    };
    await writeResult(parsed.options["result-file"], aggregate, workspaceRoot);
    output(aggregate, parsed.options.json);
    return aggregate;
  }

  const app = await resolveApplication({ workspaceRoot, selector: parsed.options.app });
  sourceCommit = resolveSourceCommit({ applicationRoot: app.root, environment });
  state.sourceCommit = sourceCommit;
  const options = {
    applicationDirectory: app.root,
    applicationId: app.application.id,
    workspaceRoot,
    profile,
    artifactDirectory: parsed.options.artifact
      ? resolveArtifactDirectory(app.root, parsed.options.artifact)
      : app.artifactDirectory,
    environment,
    sourceCommit
  };
  const result = await runJournaledOperation({
    application: app,
    operation: state.operation,
    profile,
    sourceCommit,
    environment,
    state,
    outputManager,
    events,
    execute: (operationId, operationEvents) => handlers[parsed.command]({
      ...options,
      operationId,
      ...(parsed.command === "migrate" ? { mode: parsed.mode } : {}),
      ...(parsed.command === "deploy" ? { dryRun: Boolean(parsed.options["dry-run"]) } : {}),
      events: operationEvents
    })
  });
  await writeResult(parsed.options["result-file"], result, workspaceRoot);
  outputOperationSummary(result, parsed.options.json);
  return result;
}
