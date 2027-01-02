import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assertDiagnosticsMatch, verifyDiagnostics } from "../src/index.mjs";

async function createDiagnostics() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-diagnostics-"));
  const run = path.join(root, "runs", "run-1");
  await mkdir(path.join(run, "tasks"), { recursive: true });
  await writeFile(path.join(run, "manifest.json"), JSON.stringify({ schemaVersion: 2, status: "success", storageErrors: [], eventCount: 1, tasks: [] }));
  await writeFile(path.join(run, "events.jsonl"), JSON.stringify({ type: "command.completed", data: { status: "success" } }) + "\n");
  await writeFile(path.join(run, "result.json"), JSON.stringify({ status: "success" }));
  return { root, run };
}

test("verifies run manifests, event streams and deterministic file inventory", async () => {
  const { root } = await createDiagnostics();
  try {
    const first = await verifyDiagnostics(root);
    const second = await verifyDiagnostics(root);
    assert.equal(first.runCount, 1);
    assert.equal(first.fileCount, 3);
    assert.match(first.digest, /^[a-f0-9]{64}$/);
    assert.deepEqual(first, second);
    assert.equal(assertDiagnosticsMatch(first, second), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("continues to verify schema-v1 command-layout runs", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-diagnostics-v1-"));
  const run = path.join(root, "runs", "legacy-run");
  try {
    await mkdir(path.join(run, "command"), { recursive: true });
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({
      schemaVersion: 1, runId: "legacy-run", status: "success",
      storageErrors: [], eventCount: 1
    }));
    await writeFile(path.join(run, "events.jsonl"), JSON.stringify({
      type: "command.completed", data: { status: "success" }
    }) + "\n");
    await writeFile(path.join(run, "command/stdout.log"), "");
    await writeFile(path.join(run, "command/stderr.log"), "");
    await writeFile(path.join(run, "command/result.json"), JSON.stringify({ status: "success" }));
    const inventory = await verifyDiagnostics(root);
    assert.equal(inventory.runCount, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects incomplete event streams", async () => {
  const { root, run } = await createDiagnostics();
  try {
    await writeFile(path.join(run, "events.jsonl"), "");
    await assert.rejects(verifyDiagnostics(root), /event stream is incomplete/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects invalid event JSON", async () => {
  const { root, run } = await createDiagnostics();
  try {
    await writeFile(path.join(run, "events.jsonl"), "{invalid}\n");
    await assert.rejects(verifyDiagnostics(root), /invalid event JSON on line 1/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects storage errors in a run manifest", async () => {
  const { root, run } = await createDiagnostics();
  try {
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({ schemaVersion: 2, storageErrors: ["write failed"], eventCount: 1, tasks: [] }));
    await assert.rejects(verifyDiagnostics(root), /reports storage errors/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("rejects a terminal event that conflicts with the final manifest", async () => {
  const { root, run } = await createDiagnostics();
  try {
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({
      schemaVersion: 2,
      status: "success",
      storageErrors: [],
      eventCount: 1,
      tasks: []
    }));
    await writeFile(path.join(run, "events.jsonl"), JSON.stringify({
      type: "command.failed",
      data: { status: "failure" }
    }) + "\n");
    await assert.rejects(verifyDiagnostics(root), /terminal event does not match its final manifest/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects symlinks anywhere in diagnostics", async () => {
  const { root, run } = await createDiagnostics();
  const outside = path.join(root, "outside.log");
  try {
    await writeFile(outside, "outside");
    await symlink(outside, path.join(run, "tasks", "linked.log"));
    await assert.rejects(verifyDiagnostics(root), /symbolic link/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects an artifact inventory that differs from the pre-upload report", () => {
  assert.throws(
    () => assertDiagnosticsMatch(
      { digest: "a", fileCount: 4, runCount: 1 },
      { digest: "b", fileCount: 4, runCount: 1 }
    ),
    /differs from verified pre-upload diagnostics/
  );
});
