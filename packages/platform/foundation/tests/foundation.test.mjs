import assert from "node:assert/strict";
import test from "node:test";
import { createPlatformEventBus, publishPlatformEvent, runPlatformCommand } from "../src/index.mjs";

test("platform process runner enables command shims on Windows only", () => {
  const calls = [];
  const runner = (...args) => { calls.push(args); return { status: 0 }; };
  runPlatformCommand("npm", ["run", "build"], {}, runner, "win32");
  runPlatformCommand("npm", ["run", "build"], {}, runner, "linux");
  assert.equal(calls[0][2].shell, true);
  assert.equal(calls[1][2].shell, false);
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

test("event listener failures propagate to the publisher", async () => {
  const bus = createPlatformEventBus();
  bus.subscribe(() => { throw new Error("consumer failed"); });
  await assert.rejects(bus.publish({ type: "operation.failed", source: "test" }), /consumer failed/);
});
