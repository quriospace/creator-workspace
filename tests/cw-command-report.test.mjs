import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createCwCommandReport } from "../.github/actions/create-report/create-cw-command-report.mjs";

async function reportFor(result) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-command-report-"));
  const resultFile = path.join(directory, "result.json");
  try {
    await writeFile(resultFile, JSON.stringify(result));
    const report = await createCwCommandReport({
      COMMAND_TEXT: "cw workflow deploy --app demo",
      PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success",
      DIAGNOSTICS_OUTCOME: "success",
      UPLOAD_OUTCOME: "success",
      RESULT_FILE: resultFile
    });
    return report;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("command report includes a deployment URL from a direct deploy result", async () => {
  const report = await reportFor({
    operation: "deploy",
    status: "success",
    data: { deployment: { url: "https://demo.workers.dev" } }
  });
  assert.ok(report.lines.includes("Deployment URL: https://demo.workers.dev/"));
});

test("command report includes a deployment URL nested in a workflow result", async () => {
  const report = await reportFor({
    workflow: "deploy",
    status: "success",
    results: [{
      operation: "deploy",
      result: {
        operation: "deploy",
        status: "success",
        data: { deployment: { url: "https://demo-preview.workers.dev" } }
      }
    }]
  });
  assert.ok(report.lines.includes("Deployment URL: https://demo-preview.workers.dev/"));
});

test("command report ignores non-HTTPS or malformed deployment URLs", async () => {
  const report = await reportFor({
    operation: "deploy",
    status: "success",
    data: { deployment: { url: "javascript:alert(1)" } }
  });
  assert.equal(report.lines.some(line => line.startsWith("Deployment URL: ")), false);
});
