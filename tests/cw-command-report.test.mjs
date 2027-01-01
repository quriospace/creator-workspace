import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createCommandReport } from "../.github/actions/create-report/index.mjs";

async function reportFor(result, command = "cw workflow deploy --app demo") {
  const directory = await mkdtemp(path.join(os.tmpdir(), "command-report-"));
  const resultFile = path.join(directory, "result.json");
  try {
    await writeFile(resultFile, JSON.stringify(result));
    return await createCommandReport({
      COMMAND_TEXT: command,
      PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success",
      RESULT_FILE: resultFile,
      WORKFLOW_RUN_URL: "https://github.com/example/repo/actions/runs/1"
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("generic report renders command-owned summary without interpreting command data", async () => {
  const command = "cw workflow deploy --app demo";
  const report = await reportFor({
    schemaVersion: 1,
    command,
    status: "success",
    summary: ["Deployment completed.", "Deployment URL: https://demo.workers.dev/"],
    data: { arbitrary: { nested: true } }
  }, command);
  assert.equal(report.success, true);
  assert.ok(report.lines.includes("Deployment completed."));
  assert.ok(report.lines.includes("Deployment URL: https://demo.workers.dev/"));
  assert.ok(report.lines.some(line => line.startsWith("Workflow run: ")));
  assert.equal(report.title, "Command");
});

test("generic report rejects missing, malformed and mismatched command results", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "invalid-command-report-"));
  const resultFile = path.join(directory, "result.json");
  const environment = {
    COMMAND_TEXT: "npm run validate",
    RESULT_FILE: resultFile,
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success"
  };
  try {
    const invalid = [
      null,
      [],
      {},
      { schemaVersion: 1, command: "npm run validate", status: "unknown", summary: [] },
      { schemaVersion: 1, command: "other", status: "success", summary: [] },
      { schemaVersion: 1, command: "npm run validate", status: "success", summary: ["ok", 7] }
    ];
    for (const value of invalid) {
      await writeFile(resultFile, JSON.stringify(value));
      const report = await createCommandReport(environment);
      assert.equal(report.success, false);
      assert.ok(report.lines.some(line => line.startsWith("Structured result: ")));
    }
    await writeFile(resultFile, "{ malformed");
    assert.equal((await createCommandReport(environment)).success, false);
    assert.equal((await createCommandReport({ ...environment, RESULT_FILE: resultFile + ".missing" })).success, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("generic report renders npm and CW summaries identically", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shared-command-report-"));
  const resultFile = path.join(directory, "result.json");
  try {
    for (const command of ["npm run validate", "cw validate packages"]) {
      await writeFile(resultFile, JSON.stringify({
        schemaVersion: 1,
        command,
        status: "success",
        summary: ["23 checks passed."]
      }));
      const report = await createCommandReport({
        COMMAND_TEXT: command,
        RESULT_FILE: resultFile,
        PREPARE_OUTCOME: "success",
        EXECUTE_OUTCOME: "success"
      });
      assert.equal(report.success, true);
      assert.ok(report.lines.includes("23 checks passed."));
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
