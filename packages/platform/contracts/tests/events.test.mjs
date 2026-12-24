import assert from "node:assert/strict";
import test from "node:test";
import { createPlatformEvent, createPlatformEventBus, publishPlatformEvent } from "../src/index.mjs";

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

test("event bus delivers in order, supports unsubscribe and closes explicitly", async () => {
  const bus = createPlatformEventBus(), received = [];
  const unsubscribe = bus.subscribe(async event => { received.push("first:" + event.type); });
  bus.subscribe(event => { received.push("second:" + event.type); });
  await publishPlatformEvent(bus, { type: "operation.started", source: "test" });
  unsubscribe();
  await bus.publish({ type: "operation.completed", source: "test" });
  assert.deepEqual(received, ["first:operation.started", "second:operation.started", "second:operation.completed"]);
  bus.close();
  assert.throws(() => bus.subscribe(() => {}), /closed/);
  await assert.rejects(bus.publish({ type: "operation.failed", source: "test" }), /closed/);
});

test("listener failures propagate to the publisher", async () => {
  const bus = createPlatformEventBus();
  bus.subscribe(() => { throw new Error("consumer failed"); });
  await assert.rejects(bus.publish({ type: "operation.failed", source: "test" }), /consumer failed/);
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
