import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, rm, writeFile, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { startObservabilityViewer } from "../src/index.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-viewer-"));
  const runId = "2026-12-24T10-00-00Z-run-1";
  const run = path.join(root, ".output", "runs", runId);
  await mkdir(path.join(run, "command"), { recursive: true });
  await writeFile(path.join(run, "manifest.json"), JSON.stringify({
    command: "test", status: "success", startedAt: "2026-12-24T10:00:00Z",
    eventCount: 1, storageErrors: []
  }));
  await writeFile(path.join(run, "events.jsonl"), JSON.stringify({ type: "command.completed" }) + "\n");
  await writeFile(path.join(run, "command/stdout.log"), "finished");
  await writeFile(path.join(run, "command/stderr.log"), "");
  const workspace = path.join(root, ".output", "workspace-runs", "test-run-1");
  await mkdir(workspace, { recursive: true });
  await writeFile(path.join(workspace, "summary.json"), JSON.stringify({
    name: "validate", status: "success", steps: [], observabilityRuns: ["runs/" + runId]
  }));
  return { root, run, runId };
}

test("serves the inspector and discovers both output layouts on loopback", async () => {
  const { root, runId } = await fixture();
  const viewer = await startObservabilityViewer({ workspaceRoot: root, port: 0 });
  try {
    assert.match(viewer.url, /^http:\/\/127\.0\.0\.1:/);
    const page = await fetch(viewer.url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Creator Workspace Inspector/);
    const listing = await fetch(viewer.url + "api/runs").then(response => response.json());
    assert.equal(listing.runs.length, 1);
    assert.equal(listing.runs[0].id, runId);
    assert.equal(listing.workspaceRuns.length, 1);
    const detail = await fetch(viewer.url + "api/runs/" + encodeURIComponent(runId)).then(response => response.json());
    assert.equal(detail.events[0].type, "command.completed");
    assert.equal(detail.files["command/stdout.log"], "finished");
    const summary = await fetch(viewer.url + "api/workspace-runs/test-run-1").then(response => response.json());
    assert.equal(summary.name, "validate");
  } finally {
    await viewer.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects writes and unknown routes", async () => {
  const { root } = await fixture();
  const viewer = await startObservabilityViewer({ workspaceRoot: root, port: 0 });
  try {
    const write = await fetch(viewer.url + "api/runs", { method: "POST" });
    assert.equal(write.status, 405);
    const missing = await fetch(viewer.url + "api/not-a-route");
    assert.equal(missing.status, 404);
  } finally {
    await viewer.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects unsafe output paths and symlinked run directories", async () => {
  const { root, run } = await fixture();
  await assert.rejects(
    startObservabilityViewer({ workspaceRoot: root, outputDirectory: "../outside", port: 0 }),
    /unsafe path segment/
  );
  const runs = path.dirname(run);
  const moved = path.join(root, ".output", "runs-real");
  await rm(runs, { recursive: true, force: true });
  await symlink(moved, runs);
  const viewer = await startObservabilityViewer({ workspaceRoot: root, port: 0 });
  try {
    const response = await fetch(viewer.url + "api/runs");
    assert.equal(response.status, 400);
  } finally {
    await viewer.close();
    await rm(root, { recursive: true, force: true });
  }
});
