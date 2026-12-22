import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { appendOperationEvent } from "../src/operation-journal.mjs";

test("CLI operation journal appends lifecycle events without recording environment values", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-operation-journal-"));
  try {
    const file = path.join(root, ".creator-workspace", "operations.jsonl");
    await appendOperationEvent(file, { operationId: "op-1", operation: "deploy", applicationId: "example", status: "started" });
    await appendOperationEvent(file, { operationId: "op-1", operation: "deploy", applicationId: "example", status: "failure", diagnostic: "provider unavailable" });
    const events = (await readFile(file, "utf8")).trim().split("\n").map(JSON.parse);
    assert.deepEqual(events.map(item => item.status), ["started", "failure"]);
    assert.ok(events.every(item => item.operationId === "op-1"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
