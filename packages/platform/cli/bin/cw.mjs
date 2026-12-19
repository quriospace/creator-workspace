#!/usr/bin/env node
import path from "node:path";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { parseArguments } from "../src/cli.mjs";
import { buildApplication } from "@creator-workspace/platform-build";
import { deployApplication } from "@creator-workspace/platform-deployment";
import { runLocalTests, runLiveTests } from "@creator-workspace/platform-testing";
import { runMigrations } from "@creator-workspace/platform-migrations";
import { appendOperationEvent, createOperationResult } from "@creator-workspace/platform-contracts";

function usage() { process.stderr.write("Usage: cw build|test [--app path] [--json]\n       cw test:live --profile preview|production [--app path]\n       cw deploy --profile preview|production --artifact absolute-path [--app path] [--trusted-app path]\n       cw migrate plan|apply --profile preview|production [--app path]\n"); }
const operationId = randomUUID();
const startedAt = new Date().toISOString();
let parsed, applicationDirectory = process.cwd(), operation, profile = null, sourceCommit = process.env.SOURCE_COMMIT || null;
function safeMessage(error) {
  return String(error instanceof Error ? error.message : error).replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[redacted]@").replace(/(token|secret|password)=([^\s&]+)/gi, "$1=[redacted]");
}
try {
  parsed = parseArguments(process.argv.slice(2));
  applicationDirectory = path.resolve(parsed.options.app || process.cwd());
  profile = parsed.options.profile || null;
  operation = ({ build: "build", test: "test", "test:live": "test:live", deploy: "deploy", migrate: parsed.mode === "plan" ? "migrate:plan" : "migrate:apply" })[parsed.command];
  const applicationId = path.basename(applicationDirectory).replace(/[^a-z0-9-]/g, "") || "unknown";
  const journal = process.env.CW_OPERATION_JOURNAL || path.join(applicationDirectory, ".creator-workspace", "operations.jsonl");
  await appendOperationEvent(journal, { operationId, operation, applicationId, profile, sourceCommit, status: "started" });
  let result;
  if (parsed.command === "build") result = await buildApplication({ applicationDirectory, operationId });
  else if (parsed.command === "test") result = await runLocalTests({ applicationDirectory, operationId });
  else if (parsed.command === "test:live") result = await runLiveTests({ applicationDirectory, profile, operationId });
  else if (parsed.command === "deploy") {
    if (!parsed.options.artifact) throw new Error("Deploy requires --artifact from a completed credential-free build.");
    result = await deployApplication({ applicationDirectory, trustedApplicationDirectory: path.resolve(parsed.options["trusted-app"] || applicationDirectory), profile, artifactDirectory: path.resolve(parsed.options.artifact), operationId });
  } else if (parsed.command === "migrate" && ["plan", "apply"].includes(parsed.mode)) result = await runMigrations({ applicationDirectory, profile, mode: parsed.mode, operationId });
  else { usage(); process.exitCode = 2; }
  if (result) {
    await appendOperationEvent(journal, { operationId, operation, applicationId: result.applicationId, profile, sourceCommit, status: result.status, completedAt: result.completedAt });
    if (parsed.options["result-file"]) await writeFile(path.resolve(parsed.options["result-file"]), JSON.stringify(result, null, 2) + "\n");
    process.stdout.write(parsed.options.json ? JSON.stringify(result) + "\n" : JSON.stringify(result, null, 2) + "\n");
  }
} catch (error) {
  const message = safeMessage(error);
  if (operation) {
    const applicationId = path.basename(applicationDirectory).replace(/[^a-z0-9-]/g, "") || "unknown";
    const journal = process.env.CW_OPERATION_JOURNAL || path.join(applicationDirectory, ".creator-workspace", "operations.jsonl");
    try { await appendOperationEvent(journal, { operationId, operation, applicationId, profile, sourceCommit, status: "failure", diagnostic: message }); } catch {}
    if (parsed?.options?.["result-file"]) {
      const failure = createOperationResult({ operationId, operation, application: { id: applicationId }, profile: ["preview", "production"].includes(profile) ? profile : null, sourceCommit, status: "failure", startedAt, diagnostics: [{ code: error?.code || "OPERATION_FAILED", message, severity: "error", retryable: Boolean(error?.retryable) }] });
      try { await writeFile(path.resolve(parsed.options["result-file"]), JSON.stringify(failure, null, 2) + "\n"); } catch {}
    }
  }
  process.stderr.write("[cw] " + message + "\n");
  process.exitCode = 1;
}
