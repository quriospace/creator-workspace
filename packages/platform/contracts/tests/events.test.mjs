import assert from "node:assert/strict";
import test from "node:test";
import { createPlatformEvent } from "../src/index.mjs";

test("platform events have an immutable namespaced envelope", () => {
  const event = createPlatformEvent({ type: "operation.started", source: "platform-build", operationId: "op-1", data: { nested: { safe: true } } });
  assert.equal(event.type, "operation.started");
  assert.equal(event.source, "platform-build");
  assert.equal(event.operationId, "op-1");
  assert.equal(event.correlationId, "op-1");
  assert.equal(Object.isFrozen(event), true);
  assert.equal(Object.isFrozen(event.data.nested), true);
  assert.throws(() => createPlatformEvent({ type: "started", source: "test" }), /namespaced/);
});

test("event creation freezes a clone without freezing caller-owned nested data", () => {
  const input = { nested: { value: 1 }, list: [{ enabled: true }] };
  const event = createPlatformEvent({ type: "operation.started", source: "test", data: input });
  assert.equal(Object.isFrozen(event.data), true);
  assert.equal(Object.isFrozen(event.data.nested), true);
  assert.equal(Object.isFrozen(event.data.list[0]), true);
  assert.equal(Object.isFrozen(input), false);
  assert.equal(Object.isFrozen(input.nested), false);
  assert.equal(Object.isFrozen(input.list[0]), false);
  input.nested.value = 2;
  input.list[0].enabled = false;
  assert.equal(event.data.nested.value, 1);
  assert.equal(event.data.list[0].enabled, true);
});
