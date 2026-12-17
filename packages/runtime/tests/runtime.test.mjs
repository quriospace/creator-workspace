import assert from "node:assert/strict";
import test from "node:test";
import { createCapabilityRuntime } from "../src/index.mjs";

test("runtime registers capability services behind stable names", async () => {
  const runtime = await createCapabilityRuntime([{
    id: "fixture",
    create: async () => ({
      id: "fixture",
      version: "1.0.0",
      services: { "fixture.echo": async input => ({ value: input.value }) }
    })
  }]);
  assert.equal(runtime.has("fixture.echo"), true);
  assert.deepEqual(await runtime.invoke("fixture.echo", { value: "hello" }), { value: "hello" });
});

test("runtime rejects duplicate capability services", async () => {
  await assert.rejects(() => createCapabilityRuntime([
    { id: "first", create: async () => ({ id: "first", services: { "shared.run": async () => 1 } }) },
    { id: "second", create: async () => ({ id: "second", services: { "shared.run": async () => 2 } }) }
  ]), /already registered/);
});

test("runtime rejects missing services instead of silently ignoring them", async () => {
  const runtime = await createCapabilityRuntime([]);
  await assert.rejects(() => runtime.invoke("missing.service", {}), /not available/);
});
