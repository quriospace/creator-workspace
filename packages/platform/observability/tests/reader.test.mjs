import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createObservabilityReader } from "../src/index.mjs";

test("public observability reader discovers CLI and workspace runs", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-observability-reader-"));
  const runId = "2026-12-24T10-00-00Z-run-1";
  const runDirectory = path.join(workspaceRoot, ".output", "runs", runId);
  const workspaceDirectory = path.join(workspaceRoot, ".output", "workspace-runs", "workspace-1");
  await mkdir(path.join(runDirectory, "command"), { recursive: true });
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
