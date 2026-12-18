import assert from "node:assert/strict";
import test from "node:test";
import { createCapabilityRuntime, createCapabilityRuntimeFromManifest } from "../src/index.mjs";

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

test("runtime composes capability packages from the application manifest", async () => {
  const manifest = {
    creatorWorkspace: {
      capabilities: {
        fixture: { package: "@creator-workspace/capability-fixture", config: { mode: "test" } }
      }
    }
  };
  const runtime = await createCapabilityRuntimeFromManifest(manifest, {
    "@creator-workspace/capability-fixture": {
      metadata: { contractVersion: 1, id: "fixture", requires: [], provides: ["fixture.run"] },
      create: async ({ config }) => ({
        id: "fixture",
        services: { "fixture.run": async () => config.mode }
      })
    }
  });
  assert.deepEqual(runtime.capabilities.map(item => item.id), ["fixture"]);
  assert.equal(await runtime.invoke("fixture.run"), "test");
});

test("runtime rejects a declared capability package that is not loaded", async () => {
  await assert.rejects(
    () => createCapabilityRuntimeFromManifest({
      capabilities: { missing: { package: "missing-package" } }
    }, {}),
    /Declared capability package is not loaded/
  );
});

test("runtime rejects loaded packages not declared by the application", async () => {
  await assert.rejects(
    () => createCapabilityRuntimeFromManifest({ capabilities: {} }, { extra: {} }),
    /Loaded capability package is not declared/
  );
});

test("runtime rejects package metadata that does not match the application declaration", async () => {
  await assert.rejects(
    () => createCapabilityRuntimeFromManifest({
      capabilities: { expected: { package: "fixture" } }
    }, {
      fixture: {
        metadata: { contractVersion: 1, id: "other", requires: [], provides: [] },
        create: async () => ({})
      }
    }),
    /does not match declared capability/
  );
});

test("runtime rejects a manifest-declared capability that is not registered", async () => {
  await assert.rejects(
    () => createCapabilityRuntime([], {
      expectedCapabilities: [{ id: "declared", requires: [], provides: ["declared.run"] }]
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
      expectedCapabilities: [{ id: "fixture", requires: [], provides: ["fixture.expected"] }]
    }),
    /runtime services do not match declared provides metadata/
  );
});

test("capabilities receive only the host services declared in requires", async () => {
  let receivedServices;
  const runtime = await createCapabilityRuntime([{
    id: "records",
    create: async ({ services }) => {
      receivedServices = services;
      return {
        id: "records",
        services: { "records.list": ({ ownerId }) => services.database.list(ownerId) }
      };
    }
  }], {
    services: {
      database: { async list(ownerId) { return [{ id: "record-1", ownerId }]; } },
      unrelated: { async execute() { return "not exposed"; } }
    },
    expectedCapabilities: [{
      id: "records",
      requires: ["database"],
      provides: ["records.list"]
    }]
  });

  assert.deepEqual(Object.keys(receivedServices), ["database"]);
  assert.equal(Object.isFrozen(receivedServices), true);
  assert.deepEqual(await runtime.invoke("records.list", { ownerId: "user-1" }), [
    { id: "record-1", ownerId: "user-1" }
  ]);
});

test("runtime rejects unavailable required host services", async () => {
  await assert.rejects(
    () => createCapabilityRuntime([{
      id: "records",
      create: async () => ({ id: "records", services: { "records.list": async () => [] } })
    }], {
      services: {},
      expectedCapabilities: [{ id: "records", requires: ["database"], provides: ["records.list"] }]
    }),
    /requires unavailable host services: database/
  );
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
