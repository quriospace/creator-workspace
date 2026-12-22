import path from "node:path";
import { randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { discoverApplications, resolveApplication } from "@creator-workspace/platform-registry";
import { runApplicationWorkflow } from "@creator-workspace/platform-orchestration";
import { buildApplication } from "@creator-workspace/platform-build";
import { deployApplication } from "@creator-workspace/platform-deployment";
import { runLocalTests, runLiveTests } from "@creator-workspace/platform-testing";
import { runMigrations } from "@creator-workspace/platform-migrations";
import { appendOperationEvent } from "@creator-workspace/platform-contracts";
import { output, safeMessage, writeResult } from "../runtime.mjs";

export async function runOperationCommand({ parsed, workspaceRoot, environment, state }) {
  const sourceCommit = environment.SOURCE_COMMIT || null;
  const profile = parsed.options.profile || null;
  state.sourceCommit = sourceCommit;
  state.profile = profile;

  const journal = async event => {
    state.applicationDirectory = event.application.root;
    const journalPath = environment.CW_OPERATION_JOURNAL ||
      path.join(state.applicationDirectory, ".creator-workspace", "operations.jsonl");
    const status = event.phase === "completed" ? event.result.status :
      event.phase === "failed" ? "failure" : "started";
    state.activeJournalPath = journalPath;
    state.activeOperationId = event.operationId;
    state.activeApplicationId = event.application.application.id;
    await appendOperationEvent(journalPath, {
      operationId: event.operationId,
      operation: event.operation,
      applicationId: event.application.application.id,
      profile,
      sourceCommit,
      status,
      diagnostic: event.error ? safeMessage(event.error) : undefined
    });
    if (event.phase === "completed" || event.phase === "failed") state.activeOperationId = null;
  };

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
      workspaceRoot,
      selector: parsed.options.app,
      profile,
      artifactDirectory: parsed.options.artifact ? path.resolve(parsed.options.artifact) : undefined,
      environment,
      sourceCommit,
      onEvent: journal
    });
    const last = result.results[result.results.length - 1];
    const resultValue = workflow === "deploy" && stage === "deploy" && last ? last.result : result;
    await writeResult(parsed.options["result-file"], resultValue);
    output(result, parsed.options.json);
    return;
  }

  const handlers = {
    build: buildApplication,
    test: runLocalTests,
    "test:live": runLiveTests,
    deploy: deployApplication,
    migrate: runMigrations
  };
  state.operation = parsed.command === "migrate" ? "migrate:" + parsed.mode : parsed.command;

  if (parsed.options.all) {
    const applications = await discoverApplications({ workspaceRoot });
    if (!applications.length) throw new Error("No applications were discovered for --all.");
    const results = [];
    for (const app of applications) {
      state.applicationDirectory = app.root;
      const operationId = randomUUID();
      const journalPath = environment.CW_OPERATION_JOURNAL ||
        path.join(app.root, ".creator-workspace", "operations.jsonl");
      state.activeJournalPath = journalPath;
      state.activeOperationId = operationId;
      state.activeApplicationId = app.application.id;
      await appendOperationEvent(journalPath, {
        operationId, operation: state.operation, applicationId: app.application.id,
        profile, sourceCommit, status: "started"
      });
      try {
        const handler = parsed.command === "build" ? buildApplication : runLocalTests;
        const result = await handler({
          applicationDirectory: app.root,
          artifactDirectory: app.artifactDirectory,
          environment,
          sourceCommit,
          operationId
        });
        await appendOperationEvent(journalPath, {
          operationId, operation: state.operation, applicationId: app.application.id,
          profile, sourceCommit, status: result.status, completedAt: result.completedAt
        });
        state.activeOperationId = null;
        results.push(result);
      } catch (error) {
        const message = safeMessage(error);
        try {
          await appendOperationEvent(journalPath, {
            operationId, operation: state.operation, applicationId: app.application.id,
            profile, sourceCommit, status: "failure", diagnostic: message
          });
        } catch {}
        state.activeOperationId = null;
        throw error;
      }
    }
    const aggregate = {
      operation: state.operation,
      status: "success",
      applications: results.map(result => result.application),
      results
    };
    await writeResult(parsed.options["result-file"], aggregate);
    output(aggregate, parsed.options.json);
    return;
  }

  const app = await resolveApplication({ workspaceRoot, selector: parsed.options.app });
  state.applicationDirectory = app.root;
  const operationId = randomUUID();
  const journalPath = environment.CW_OPERATION_JOURNAL ||
    path.join(app.root, ".creator-workspace", "operations.jsonl");
  state.activeJournalPath = journalPath;
  state.activeOperationId = operationId;
  state.activeApplicationId = app.application.id;
  await appendOperationEvent(journalPath, {
    operationId, operation: state.operation, applicationId: app.application.id,
    profile, sourceCommit, status: "started"
  });
  const options = {
    applicationDirectory: app.root,
    profile,
    artifactDirectory: parsed.options.artifact ? path.resolve(parsed.options.artifact) : app.artifactDirectory,
    environment,
    sourceCommit,
    operationId
  };
  const result = parsed.command === "migrate"
    ? await handlers.migrate({ ...options, mode: parsed.mode })
    : await handlers[parsed.command](options);
  await appendOperationEvent(journalPath, {
    operationId, operation: state.operation, applicationId: app.application.id,
    profile, sourceCommit, status: result.status, completedAt: result.completedAt
  });
  state.activeOperationId = null;
  await writeResult(parsed.options["result-file"], result);
  output(result, parsed.options.json);
}
