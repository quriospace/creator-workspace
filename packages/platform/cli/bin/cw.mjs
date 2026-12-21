#!/usr/bin/env node
import path from "node:path";
import { randomUUID } from "node:crypto";
import { writeFile, appendFile } from "node:fs/promises";
import { parseArguments } from "../src/cli.mjs";
import { loadEnvironment } from "../src/environment.mjs";
import { discoverApplications, resolveApplication } from "@creator-workspace/platform-registry";
import { runApplicationWorkflow, validatePackages } from "@creator-workspace/platform-orchestration";
import { buildApplication } from "@creator-workspace/platform-build";
import { deployApplication } from "@creator-workspace/platform-deployment";
import { runLocalTests, runLiveTests } from "@creator-workspace/platform-testing";
import { runMigrations } from "@creator-workspace/platform-migrations";
import { appendOperationEvent, createOperationResult } from "@creator-workspace/platform-contracts";

function safeMessage(error) {
  return String(error instanceof Error ? error.message : error)
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[redacted]@")
    .replace(/(token|secret|password)=([^\s&]+)/gi, "$1=[redacted]");
}
function output(value, json) {
  process.stdout.write((json ? JSON.stringify(value) : JSON.stringify(value, null, 2)) + "\n");
}
function relative(root, directory) {
  const value = path.relative(root, directory);
  return value || ".";
}
async function writeResult(file, result) {
  if (file) await writeFile(path.resolve(file), JSON.stringify(result, null, 2) + "\n");
}
async function main() {
  const startedAt = new Date().toISOString();
  let parsed, operation = null, applicationDirectory = process.cwd(), profile = null, sourceCommit = process.env.SOURCE_COMMIT || null;
  let activeJournalPath = null, activeOperationId = null, activeApplicationId = null;
  try {
    parsed = parseArguments(process.argv.slice(2));
    const root = process.cwd();
    if (parsed.command === "validate") {
      const result = await validatePackages({
        workspaceRoot: root,
        variant: parsed.options.variant || "must",
        base: parsed.options.base,
        head: parsed.options.head,
        packageId: parsed.options.package,
        runAllPackages: Boolean(parsed.options["all-packages"]),
        scope: parsed.options.scope || "all",
        includeDependents: !parsed.options["skip-dependents"],
        contractsOnly: Boolean(parsed.options["contracts-only"])
      });
      if (result.contractsOnly) {
        process.stdout.write("Validated " + result.packages.length + " package declarations.\\n");
      } else {
        process.stdout.write("Selected " + result.selected.length + " package(s) for " + result.variant +
          (result.packageId ? " and dependents of " + result.packageId : "") + ".\\n");
      }
      return;
    }

    if (parsed.command === "apps") {
      if (parsed.mode === "list") {
        const applications = await discoverApplications({ workspaceRoot: root });
        const rows = applications.map(app => ({
          id: app.application.id,
          name: app.application.name,
          version: app.application.version,
          path: relative(root, app.root)
        }));
        output(rows, parsed.options.json);
        if (!rows.length) process.exitCode = 1;
        return;
      }
      const app = await resolveApplication({ workspaceRoot: root, selector: parsed.options.app });
      if (parsed.options["require-migrations"] && !app.contract.migrations) {
        throw new Error("Selected application does not declare database migrations.");
      }
      const resolved = { id: app.application.id, name: app.application.name, version: app.application.version, path: relative(root, app.root) };
      if (process.env.GITHUB_OUTPUT) {
        await appendFile(process.env.GITHUB_OUTPUT, "app_id=" + resolved.id + "\napp_path=" + resolved.path + "\n");
      }
      output(resolved, parsed.options.json);
      return;
    }

    const environment = await loadEnvironment({ envFile: parsed.options["env-file"], cwd: root, baseEnvironment: process.env });
    sourceCommit = environment.SOURCE_COMMIT || null;
    profile = parsed.options.profile || null;
    const journal = async event => {
      applicationDirectory = event.application.root;
      const journalPath = environment.CW_OPERATION_JOURNAL || path.join(applicationDirectory, ".creator-workspace", "operations.jsonl");
      const status = event.phase === "completed" ? event.result.status : event.phase === "failed" ? "failure" : "started";
      activeJournalPath = journalPath;
      activeOperationId = event.operationId;
      activeApplicationId = event.application.application.id;
      await appendOperationEvent(journalPath, {
        operationId: event.operationId,
        operation: event.operation,
        applicationId: event.application.application.id,
        profile,
        sourceCommit,
        status,
        diagnostic: event.error ? safeMessage(event.error) : undefined
      });
      if (event.phase === "completed" || event.phase === "failed") activeOperationId = null;
    };

    if (parsed.command === "workflow") {
      const workflow = parsed.mode.startsWith("migrate:") ? "migrate" : parsed.mode;
      const migrationOperation = parsed.mode.startsWith("migrate:") ? parsed.mode.slice("migrate:".length) : undefined;
      operation = workflow === "deploy" ? "deploy" : "migrate:" + migrationOperation;
      const stage = parsed.options.stage || "all";
      const result = await runApplicationWorkflow({
        workflow,
        operation: migrationOperation,
        stage,
        workspaceRoot: root,
        selector: parsed.options.app,
        profile,
        artifactDirectory: parsed.options.artifact ? path.resolve(parsed.options.artifact) : undefined,
        environment,
        sourceCommit,
        onEvent: journal
      });
      const last = result.results[result.results.length - 1];
      const resultFileValue = workflow === "deploy" && stage === "deploy" && last ? last.result : result;
      await writeResult(parsed.options["result-file"], resultFileValue);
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
    operation = parsed.command === "migrate" ? "migrate:" + parsed.mode : parsed.command;
    if (parsed.options.all) {
      const applications = await discoverApplications({ workspaceRoot: root });
      if (!applications.length) throw new Error("No applications were discovered for --all.");
      const results = [];
      for (const app of applications) {
        applicationDirectory = app.root;
        const operationId = randomUUID();
        const journalPath = environment.CW_OPERATION_JOURNAL || path.join(app.root, ".creator-workspace", "operations.jsonl");
        activeJournalPath = journalPath;
        activeOperationId = operationId;
        activeApplicationId = app.application.id;
        await appendOperationEvent(journalPath, { operationId, operation, applicationId: app.application.id, profile, sourceCommit, status: "started" });
        try {
          const handler = parsed.command === "build" ? buildApplication : runLocalTests;
          const result = await handler({ applicationDirectory: app.root, artifactDirectory: app.artifactDirectory, environment, sourceCommit, operationId });
          await appendOperationEvent(journalPath, { operationId, operation, applicationId: app.application.id, profile, sourceCommit, status: result.status, completedAt: result.completedAt });
          activeOperationId = null;
          results.push(result);
        } catch (error) {
          const message = safeMessage(error);
          try { await appendOperationEvent(journalPath, { operationId, operation, applicationId: app.application.id, profile, sourceCommit, status: "failure", diagnostic: message }); } catch {}
          activeOperationId = null;
          throw error;
        }
      }
      const aggregate = { operation, status: "success", applications: results.map(result => result.application), results };
      await writeResult(parsed.options["result-file"], aggregate);
      output(aggregate, parsed.options.json);
      return;
    }
    const app = await resolveApplication({ workspaceRoot: root, selector: parsed.options.app });
    applicationDirectory = app.root;
    const operationId = randomUUID();
    const journalPath = environment.CW_OPERATION_JOURNAL || path.join(app.root, ".creator-workspace", "operations.jsonl");
    activeJournalPath = journalPath;
    activeOperationId = operationId;
    activeApplicationId = app.application.id;
    await appendOperationEvent(journalPath, { operationId, operation, applicationId: app.application.id, profile, sourceCommit, status: "started" });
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
    await appendOperationEvent(journalPath, { operationId, operation, applicationId: app.application.id, profile, sourceCommit, status: result.status, completedAt: result.completedAt });
    activeOperationId = null;
    await writeResult(parsed.options["result-file"], result);
    output(result, parsed.options.json);
  } catch (error) {
    const message = safeMessage(error);
    if (activeJournalPath && activeOperationId) {
      try { await appendOperationEvent(activeJournalPath, { operationId: activeOperationId, operation, applicationId: activeApplicationId || "unknown", profile, sourceCommit, status: "failure", diagnostic: message }); } catch {}
    }
    process.stderr.write("[cw] " + message + "\n");
    if (parsed?.options?.["result-file"] && operation) {
      const failure = createOperationResult({
        operationId: randomUUID(),
        operation,
        application: { id: activeApplicationId || path.basename(applicationDirectory).replace(/[^a-z0-9-]/g, "") || "unknown" },
        profile: ["preview", "production"].includes(profile) ? profile : null,
        sourceCommit,
        status: "failure",
        startedAt,
        diagnostics: [{ code: error?.code || "OPERATION_FAILED", message, severity: "error", retryable: Boolean(error?.retryable) }]
      });
      try { await writeResult(parsed.options["result-file"], failure); } catch {}
    }
    process.exitCode = 1;
  }
}
await main();
