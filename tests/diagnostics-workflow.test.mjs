import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { verifyDiagnostics } from "@creator-workspace/platform-observability";
import { runDiagnosticsCommand } from "../packages/platform/cli/src/commands/diagnostics.mjs";
import { createCwCommandReport } from "../.github/actions/create-report/create-cw-command-report.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-diagnostics-"));
  const run = path.join(root, "runs", "run-1");
  await mkdir(path.join(run, "command"), { recursive: true });
  await writeFile(path.join(run, "manifest.json"), JSON.stringify({ storageErrors: [], eventCount: 2, status: "success" }));
  await writeFile(path.join(run, "events.jsonl"), [
    { type: "operation.started" },
    { type: "command.completed", data: { status: "success" } }
  ].map(event => JSON.stringify(event)).join("\n") + "\n");
  await writeFile(path.join(run, "command/stdout.log"), "started\n");
  await writeFile(path.join(run, "command/stderr.log"), "");
  return { root, run };
}

test("diagnostics CLI verifies complete runs and writes a stable inventory", async () => {
  const { root } = await fixture();
  const report = path.join(root, "report.json");
  try {
    const result = await runDiagnosticsCommand({ options: { directory: root, report } });
    assert.equal(result.runCount, 1);
    assert.equal(result.fileCount, 4);
    assert.match(result.digest, /^[a-f0-9]{64}$/);
    assert.equal(JSON.parse(await (await import("node:fs/promises")).readFile(report, "utf8")).digest, result.digest);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("diagnostics verifier rejects storage errors, incomplete events, malformed JSON and missing files", async () => {
  const { root, run } = await fixture();
  try {
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({ storageErrors: ["write failed"], eventCount: 1 }));
    await assert.rejects(() => verifyDiagnostics(root), /storage errors/);
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({ storageErrors: [], eventCount: 3, status: "success" }));
    await assert.rejects(() => verifyDiagnostics(root), /incomplete/);
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({ storageErrors: [], eventCount: 1 }));
    await writeFile(path.join(run, "events.jsonl"), "{bad json}\n");
    await assert.rejects(() => verifyDiagnostics(root), /invalid event JSON/);
    await rm(path.join(run, "command/stderr.log"));
    await assert.rejects(() => verifyDiagnostics(root), /missing a regular required file/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("command success is independent of diagnostic verification and artifact retention", async () => {
  const resultFile = path.join(os.tmpdir(), "cw-report-" + process.pid + ".json");
  try {
    await writeFile(resultFile, JSON.stringify({ status: "success", operation: "deploy" }));
    const base = { COMMAND_TEXT: "cw deploy --app idea-garden", PREPARE_OUTCOME: "success", EXECUTE_OUTCOME: "success", DIAGNOSTICS_OUTCOME: "success", UPLOAD_OUTCOME: "success", RESULT_FILE: resultFile };
    assert.equal((await createCwCommandReport(base)).success, true);
    const retentionFailure = await createCwCommandReport({ ...base, DIAGNOSTICS_OUTCOME: "failure", UPLOAD_OUTCOME: "failure" });
    assert.equal(retentionFailure.success, true);
    assert.equal(retentionFailure.diagnostics.verified, false);
    assert.equal(retentionFailure.diagnostics.artifactUploaded, false);
    assert.equal((await createCwCommandReport({ ...base, RESULT_FILE: resultFile + ".missing" })).success, false);
  } finally { await rm(resultFile, { force: true }); }
});

test("validation commands do not require a structured operation result", async () => {
  const report = await createCwCommandReport({ COMMAND_TEXT: "cw validate packages", PREPARE_OUTCOME: "success", EXECUTE_OUTCOME: "success", DIAGNOSTICS_OUTCOME: "success", UPLOAD_OUTCOME: "success", DOWNLOAD_OUTCOME: "success", ARTIFACT_VERIFY_OUTCOME: "success" });
  assert.equal(report.success, true);
});
