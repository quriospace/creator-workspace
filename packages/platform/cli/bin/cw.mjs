#!/usr/bin/env node
import path from "node:path";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { parseArguments } from "../src/cli.mjs";
import { loadEnvironment } from "../src/environment.mjs";
import { runWorkspaceOperation, discoverApplications } from "@creator-workspace/platform-orchestration";
import { appendOperationEvent, createOperationResult } from "@creator-workspace/platform-contracts";

function usage() {
  process.stderr.write("Usage: cw apps list [--json]\n       cw build|test [--app <id-or-path>|--all] [--env-file path] [--json]\n       cw test:live --profile preview|production [--app <id-or-path>] [--env-file path]\n       cw deploy --profile preview|production --artifact path [--app <id-or-path>] [--env-file path]\n       cw migrate plan|apply --profile preview|production [--app <id-or-path>] [--env-file path]\n");
}
const startedAt = new Date().toISOString();
let parsed, applicationDirectory = process.cwd(), operation, profile = null, sourceCommit = process.env.SOURCE_COMMIT || null, environment = process.env;
function safeMessage(error) {
  return String(error instanceof Error ? error.message : error)
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[redacted]@")
    .replace(/(token|secret|password)=([^\s&]+)/gi, "$1=[redacted]");
}
try {
  parsed = parseArguments(process.argv.slice(2));
  if (parsed.command === "apps") {
    const applications = await discoverApplications({ workspaceRoot: process.cwd() });
    const rows = applications.map(app => ({ id: app.application.id, name: app.application.name, version: app.application.version, path: path.relative(process.cwd(), app.root) || "." }));
    process.stdout.write(parsed.options.json ? JSON.stringify(rows) + "\n" : rows.map(app => app.id + "\t" + app.name + "@" + app.version + "\t" + app.path).join("\n") + (rows.length ? "\n" : ""));
    if (!rows.length) process.exitCode = 1;
  } else {
    environment = await loadEnvironment({ envFile: parsed.options["env-file"], cwd: process.cwd(), baseEnvironment: process.env });
    sourceCommit = environment.SOURCE_COMMIT || null;
    profile = parsed.options.profile || null;
    operation = ({ build: "build", test: "test", "test:live": "test:live", deploy: "deploy", migrate: parsed.mode === "plan" ? "migrate:plan" : "migrate:apply" })[parsed.command];
    const results = await runWorkspaceOperation({
      operation, workspaceRoot: process.cwd(), selector: parsed.options.app, all: Boolean(parsed.options.all),
      profile, artifactDirectory: parsed.options.artifact ? path.resolve(parsed.options.artifact) : undefined,
      environment, sourceCommit,
      onEvent: async event => {
        applicationDirectory = event.application.root;
        const journal = environment.CW_OPERATION_JOURNAL || path.join(event.application.root, ".creator-workspace", "operations.jsonl");
        const status = event.phase === "completed" ? event.result.status : event.phase === "failed" ? "failure" : "started";
        await appendOperationEvent(journal, { operationId: event.operationId, operation, applicationId: event.application.application.id, profile, sourceCommit, status });
      }
    });
    const output = results.length === 1 ? results[0].result : {
      operation, status: "success", applications: results.map(item => item.result)
    };
    if (parsed.options["result-file"]) await writeFile(path.resolve(parsed.options["result-file"]), JSON.stringify(output, null, 2) + "\n");
    process.stdout.write(parsed.options.json ? JSON.stringify(output) + "\n" : JSON.stringify(output, null, 2) + "\n");
  }
} catch (error) {
  const message = safeMessage(error);
  if (operation && parsed?.options?.["result-file"]) {
    const applicationId = path.basename(applicationDirectory).replace(/[^a-z0-9-]/g, "") || "unknown";
    const failure = createOperationResult({ operationId: randomUUID(), operation, application: { id: applicationId }, profile: ["preview", "production"].includes(profile) ? profile : null, sourceCommit, status: "failure", startedAt, diagnostics: [{ code: error?.code || "OPERATION_FAILED", message, severity: "error", retryable: Boolean(error?.retryable) }] });
    try { await writeFile(path.resolve(parsed.options["result-file"]), JSON.stringify(failure, null, 2) + "\n"); } catch {}
  }
  process.stderr.write("[cw] " + message + "\n");
  process.exitCode = 1;
}
