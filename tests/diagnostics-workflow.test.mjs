import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { verifyDiagnostics } from "@creator-workspace/platform-observability";
import { runVerification } from "../.github/scripts/verify-diagnostics.mjs";
import { createCommandReport } from "../.github/scripts/report-command.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-diagnostics-"));
  const run = path.join(root, "runs", "run-1");
  await mkdir(path.join(run, "command"), { recursive: true });
  await writeFile(path.join(run, "manifest.json"), JSON.stringify({ storageErrors: [], eventCount: 2, status: "success" }));
  await writeFile(path.join(run, "events.jsonl"), [\n    { type: "operation.started" },\n    { type: "command.completed", data: { status: "success" } }\n  ].map(event => JSON.stringify(event)).join("\\n") + "\\n");
  await writeFile(path.join(run, "command/stdout.log"), "started\n");
  await writeFile(path.join(run, "command/stderr.log"), "");
  return { root, run };
}

test("diagnostics verifier accepts complete runs and returns a stable inventory", async () => {
  const { root } = await fixture();
  try { const result = await verifyDiagnostics(root); assert.equal(result.runCount, 1); assert.equal(result.fileCount, 4); assert.match(result.digest, /^[a-f0-9]{64}$/); }
  finally { await rm(root, { recursive: true, force: true }); }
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

test("post-download verification rejects changed artifacts", async () => {
  const { root } = await fixture(), report = path.join(root, "pre-upload.json");
  try {
    const before = await verifyDiagnostics(root);
    await writeFile(report, JSON.stringify(before));
    await writeFile(path.join(root, "runs/run-1/command/stdout.log"), "changed\n");
    await assert.rejects(() => runVerification({ directory: root, compare: report }), /differs from/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("command report requires successful diagnostics and a valid operation result", async () => {
  const resultFile = path.join(os.tmpdir(), "cw-report-" + process.pid + ".json");
  try {
    await writeFile(resultFile, JSON.stringify({ status: "success", operation: "deploy" }));
    const base = { COMMAND_TEXT: "cw deploy --app idea-garden", PREPARE_OUTCOME: "success", EXECUTE_OUTCOME: "success", DIAGNOSTICS_OUTCOME: "success", UPLOAD_OUTCOME: "success", DOWNLOAD_OUTCOME: "success", ARTIFACT_VERIFY_OUTCOME: "success", RESULT_FILE: resultFile };
    assert.equal((await createCommandReport(base)).success, true);
    assert.equal((await createCommandReport({ ...base, UPLOAD_OUTCOME: "failure" })).success, false);
    assert.equal((await createCommandReport({ ...base, RESULT_FILE: resultFile + ".missing" })).success, false);
  } finally { await rm(resultFile, { force: true }); }
});

test("validation commands do not require a structured operation result", async () => {
  const report = await createCommandReport({ COMMAND_TEXT: "cw validate packages", PREPARE_OUTCOME: "success", EXECUTE_OUTCOME: "success", DIAGNOSTICS_OUTCOME: "success", UPLOAD_OUTCOME: "success", DOWNLOAD_OUTCOME: "success", ARTIFACT_VERIFY_OUTCOME: "success" });
  assert.equal(report.success, true);
});
