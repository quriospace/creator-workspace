import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { verifyDiagnostics } from "@creator-workspace/platform-observability";
import { runDiagnosticsCommand } from "../packages/platform/cli/src/commands/diagnostics.mjs";
import { createCommandReport } from "../.github/actions/create-report/index.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-diagnostics-"));
  const run = path.join(root, "runs", "run-1");
  await mkdir(path.join(run, "tasks"), { recursive: true });
  await writeFile(path.join(run, "manifest.json"), JSON.stringify({ schemaVersion: 2, storageErrors: [], eventCount: 2, status: "success", tasks: [] }));
  await writeFile(path.join(run, "events.jsonl"), [
    { type: "operation.started" },
    { type: "command.completed", data: { status: "success" } }
  ].map(event => JSON.stringify(event)).join("\n") + "\n");
  await writeFile(path.join(run, "result.json"), JSON.stringify({ status: "success" }));
  return { root, run };
}

test("diagnostics CLI verifies complete runs and writes a stable inventory", async () => {
  const { root } = await fixture();
  const report = path.join(root, "report.json");
  try {
    const result = await runDiagnosticsCommand({ options: { directory: root, report } });
    assert.equal(result.runCount, 1);
    assert.equal(result.fileCount, 3);
    assert.match(result.digest, /^[a-f0-9]{64}$/);
    assert.equal(JSON.parse(await (await import("node:fs/promises")).readFile(report, "utf8")).digest, result.digest);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("diagnostics verifier rejects storage errors, incomplete events, malformed JSON and missing files", async () => {
  const { root, run } = await fixture();
  try {
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({ schemaVersion: 2, storageErrors: ["write failed"], eventCount: 1, tasks: [] }));
    await assert.rejects(() => verifyDiagnostics(root), /storage errors/);
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({ schemaVersion: 2, storageErrors: [], eventCount: 3, status: "success", tasks: [] }));
    await assert.rejects(() => verifyDiagnostics(root), /incomplete/);
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({ schemaVersion: 2, storageErrors: [], eventCount: 1, tasks: [] }));
    await writeFile(path.join(run, "events.jsonl"), "{bad json}\n");
    await assert.rejects(() => verifyDiagnostics(root), /invalid event JSON/);
    await rm(path.join(run, "result.json"));
    await assert.rejects(() => verifyDiagnostics(root), /missing a regular required file/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("command success is independent of diagnostic verification", async () => {
  const resultFile = path.join(os.tmpdir(), "cw-report-" + process.pid + ".json");
  try {
    const command = "cw deploy --app idea-garden";
    await writeFile(resultFile, JSON.stringify({
      schemaVersion: 1,
      command,
      status: "success",
      summary: ["Deployment completed.", "Deployment URL: https://idea-garden.example/"],
      data: { operation: "deploy" }
    }));
    const base = {
      COMMAND_TEXT: command,
      PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success",
      DIAGNOSTICS_OUTCOME: "success",
      RESULT_FILE: resultFile
    };
    const success = await createCommandReport(base);
    assert.equal(success.success, true);
    assert.ok(success.lines.includes("Deployment URL: https://idea-garden.example/"));
    const retentionFailure = await createCommandReport({
      ...base, DIAGNOSTICS_OUTCOME: "failure"
    });
    assert.equal(retentionFailure.success, true);
    assert.ok(retentionFailure.lines.includes("Diagnostics verification: failure"));
    assert.equal((await createCommandReport({
      ...base, RESULT_FILE: resultFile + ".missing"
    })).success, false);
  } finally {
    await rm(resultFile, { force: true });
  }
});;

