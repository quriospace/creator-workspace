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

test("runtime rejects a manifest-declared capability that is not registered", async () => {
  await assert.rejects(
    () => createCapabilityRuntime([], {
      expectedCapabilities: [{ id: "declared", provides: ["declared.run"] }]
    }),
    /Declared capability is not registered: declared/
  );
});

test("runtime rejects a registered capability that is not declared", async () => {
  await assert.rejects(
    () => createCapabilityRuntime([{
      id: "undeclared",
      create: async () => ({ id: "undeclared", services: { "undeclared.run": async () => true } })
    }], { expectedCapabilities: [] }),
    /Runtime capability is not declared: undeclared/
  );
});

test("runtime checks registered services against capability package metadata", async () => {
  await assert.rejects(
    () => createCapabilityRuntime([{
      id: "fixture",
      create: async () => ({ id: "fixture", services: { "fixture.actual": async () => true } })
    }], {
      expectedCapabilities: [{ id: "fixture", provides: ["fixture.expected"] }]
    }),
    /runtime services do not match declared provides metadata/
  );
});

test("runtime injects host services without exposing provider-specific bindings", async () => {
  const createRecordsCapability = async ({ services }) => ({
    id: "records",
    version: "1.0.0",
    services: {
      "records.list": ({ ownerId }) => services.database.list(ownerId)
    }
  });

  const localRuntime = await createCapabilityRuntime([
    { id: "records", create: createRecordsCapability }
  ], {
    services: {
      database: {
        async list(ownerId) {
          return [{ id: "local-1", ownerId }];
        }
      }
    }
  });

  const hostedRuntime = await createCapabilityRuntime([
    { id: "records", create: createRecordsCapability }
  ], {
    services: {
      database: {
        async list(ownerId) {
          return [{ id: "hosted-1", ownerId }];
        }
      }
    }
  });

  assert.deepEqual(await localRuntime.invoke("records.list", { ownerId: "user-1" }), [
    { id: "local-1", ownerId: "user-1" }
  ]);
  assert.deepEqual(await hostedRuntime.invoke("records.list", { ownerId: "user-1" }), [
    { id: "hosted-1", ownerId: "user-1" }
  ]);
});

test("runtime rejects invalid platform service registries", async () => {
  await assert.rejects(
    () => createCapabilityRuntime([], { services: [] }),
    /Platform services must be an object/
  );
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
