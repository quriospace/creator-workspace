import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createObservabilityReader } from "../src/index.mjs";

test("public observability reader discovers task-first and workspace runs", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-observability-reader-"));
  const runId = "2027-01-02T10-00-00Z-run-1";
  const runDirectory = path.join(workspaceRoot, ".output", "runs", runId);
  const taskId = "validation-task-1";
  const taskSegment = "validation-task-1-" + (await import("node:crypto")).createHash("sha256").update(taskId).digest("hex").slice(0, 8);
  const taskDirectory = path.join(runDirectory, "tasks", taskSegment);
  const workspaceDirectory = path.join(workspaceRoot, ".output", "workspace-runs", "workspace-1");
  await mkdir(taskDirectory, { recursive: true });
  await mkdir(workspaceDirectory, { recursive: true });
  await writeFile(path.join(runDirectory, "manifest.json"), JSON.stringify({
    schemaVersion: 2, command: "validate workspaces", status: "failure",
    startedAt: "2027-01-02T10:00:00Z", eventCount: 1, storageErrors: [],
    tasks: [{ taskId, parentTaskId: null, status: "failure", outputs: [
      { stream: "stdout", path: "tasks/" + taskSegment + "/stdout.log" }
    ] }]
  }));
  await writeFile(path.join(runDirectory, "result.json"), JSON.stringify({ status: "failure" }));
  await writeFile(path.join(runDirectory, "events.jsonl"), JSON.stringify({ type: "command.failed" }) + "\n");
  await writeFile(path.join(taskDirectory, "task.json"), JSON.stringify({ taskId, status: "failure" }));
  await writeFile(path.join(taskDirectory, "stdout.log"), "test failed");
  await writeFile(path.join(workspaceDirectory, "summary.json"), JSON.stringify({
    name: "workspace validation", status: "failure", steps: [], observabilityRuns: ["runs/" + runId]
  }));
  try {
    const reader = await createObservabilityReader({ workspaceRoot });
    const listing = await reader.listRuns();
    assert.equal(listing.runs[0].id, runId);
    assert.equal(listing.runs[0].taskCount, 1);
    assert.equal(listing.workspaceRuns[0].id, "workspace-1");
    const run = await reader.readRun(runId);
    assert.equal(run.events[0].type, "command.failed");
    assert.equal(run.files["result.json"], JSON.stringify({ status: "failure" }));
    assert.equal(run.files["tasks/" + taskSegment + "/stdout.log"], "test failed");
    assert.equal((await reader.readWorkspaceRun("workspace-1")).name, "workspace validation");
    assert.equal(await reader.readRun("../outside"), null);
  } finally { await rm(workspaceRoot, { recursive: true, force: true }); }
});

test("observability reader remains compatible with schema-v1 command output", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-observability-reader-v1-"));
  const runDirectory = path.join(workspaceRoot, ".output", "runs", "legacy-run");
  await mkdir(path.join(runDirectory, "command"), { recursive: true });
  await writeFile(path.join(runDirectory, "manifest.json"), JSON.stringify({ schemaVersion: 1, command: "test", status: "success" }));
  await writeFile(path.join(runDirectory, "events.jsonl"), JSON.stringify({ type: "command.completed" }) + "\n");
  await writeFile(path.join(runDirectory, "command/stdout.log"), "legacy output");
  try {
    const reader = await createObservabilityReader({ workspaceRoot });
    const run = await reader.readRun("legacy-run");
    assert.equal(run.files["command/stdout.log"], "legacy output");
  } finally { await rm(workspaceRoot, { recursive: true, force: true }); }
});

  await mkdir(workspaceDirectory, { recursive: true });
  await writeFile(path.join(runDirectory, "manifest.json"), JSON.stringify({ command: "validate packages", status: "success", startedAt: "2026-12-24T10:00:00Z", eventCount: 1, storageErrors: [] }));
  await writeFile(path.join(runDirectory, "events.jsonl"), JSON.stringify({ type: "command.completed" }) + "\n");
  await writeFile(path.join(runDirectory, "command/stdout.log"), "completed");
  await writeFile(path.join(workspaceDirectory, "summary.json"), JSON.stringify({ name: "workspace validation", status: "success", steps: [], observabilityRuns: ["runs/" + runId] }));
  try {
    const reader = await createObservabilityReader({ workspaceRoot });
    const listing = await reader.listRuns();
    assert.equal(listing.runs[0].id, runId);
    assert.equal(listing.workspaceRuns[0].id, "workspace-1");
    const run = await reader.readRun(runId);
    assert.equal(run.events[0].type, "command.completed");
    assert.equal(run.files["command/stdout.log"], "completed");
    assert.equal((await reader.readWorkspaceRun("workspace-1")).name, "workspace validation");
    assert.equal(await reader.readRun("../outside"), null);
  } finally { await rm(workspaceRoot, { recursive: true, force: true }); }
});
