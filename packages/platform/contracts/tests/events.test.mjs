
import assert from "node:assert/strict";
import test from "node:test";
import { createPlatformEvent } from "../src/index.mjs";

test("platform events include optional immediate task ancestry", () => {
  const event = createPlatformEvent({
    type: "task.started", source: "platform-orchestration",
    taskId: "child-1", parentTaskId: "root-1", data: { nested: { safe: true } }
  });
  assert.equal(event.taskId, "child-1");
  assert.equal(event.parentTaskId, "root-1");
  assert.equal(event.operationId, null);
  assert.equal(event.correlationId, null);
  assert.equal(Object.isFrozen(event), true);
  assert.throws(() => createPlatformEvent({
    type: "task.started", source: "test", parentTaskId: "root-1"
  }), /requires a task ID/);
  assert.throws(() => createPlatformEvent({
    type: "task.started", source: "test", taskId: "same", parentTaskId: "same"
  }), /own parent/);
});

test("event creation freezes a clone without freezing caller-owned nested data", () => {
  const input = { nested: { value: 1 }, list: [{ enabled: true }] };
  const event = createPlatformEvent({ type: "operation.started", source: "test", data: input });
  assert.equal(Object.isFrozen(event.data), true);
  assert.equal(Object.isFrozen(event.data.nested), true);
  assert.equal(Object.isFrozen(event.data.list[0]), true);
  assert.equal(Object.isFrozen(input), false);
  input.nested.value = 2;
  input.list[0].enabled = false;
  assert.equal(event.data.nested.value, 1);
  assert.equal(event.data.list[0].enabled, true);
});
