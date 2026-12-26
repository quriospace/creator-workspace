import assert from "node:assert/strict";
import test from "node:test";
import * as runtimeApi from "@creator-workspace/runtime";
import { createCapabilityRuntimeFromManifest } from "@creator-workspace/runtime";
import { createCapabilityRuntime } from "../src/capability-runtime.mjs";

test("low-level runtime composition and provider validation are not package-root exports", () => {
  assert.equal("createCapabilityRuntime" in runtimeApi, false);
  assert.equal("validateRuntimeProvider" in runtimeApi, false);
});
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
    creatorWorkspaceApp: {
      capabilities: {
        fixture: { package: "@creator-workspace/capability-fixture", version: "^1.0.0", config: { mode: "test" } }
      }
    }
  };
  const runtime = await createCapabilityRuntimeFromManifest(manifest, {
    "@creator-workspace/capability-fixture": {
      metadata: { contractVersion: 1, id: "fixture", entry: "./src/index.mjs", requires: [], provides: ["fixture.run"] },
      version: "1.2.0", rootExport: "./src/index.mjs",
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
      capabilities: { expected: { package: "fixture", version: "1.0.0" } }
    }, {
      fixture: {
        metadata: { contractVersion: 1, id: "other", entry: "./index.mjs", requires: [], provides: [] },
        version: "1.0.0", rootExport: "./index.mjs",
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

test("runtime checks installed package version against application range", async () => {
  await assert.rejects(() => createCapabilityRuntimeFromManifest({ capabilities: { fixture: { package: "fixture", version: "^1.0.0" } } }, {
    fixture: { metadata: { contractVersion: 1, id: "fixture", entry: "./src/index.mjs", requires: [], provides: [] }, version: "2.0.0", rootExport: "./src/index.mjs", create: async () => ({ id: "fixture", services: {} }) }
  }), /installed version 2.0.0 does not satisfy/);
});
test("runtime checks root export against declared capability entry", async () => {
  await assert.rejects(() => createCapabilityRuntimeFromManifest({ capabilities: { fixture: { package: "fixture", version: "1.0.0" } } }, {
    fixture: { metadata: { contractVersion: 1, id: "fixture", entry: "./src/index.mjs", requires: [], provides: [] }, version: "1.0.0", rootExport: "./src/other.mjs", create: async () => ({ id: "fixture", services: {} }) }
  }), /root export must match/);
});

test("runtime composes declared provider services before creating capabilities", async () => {
  const manifest = { creatorWorkspaceApp: {
    runtime: { providers: { fixture: { provider: "@example/provider-fixture", config: { mode: "safe" } } } },
    capabilities: { fixture: { package: "@example/capability-fixture", version: "^1.0.0" } }
  } };
  const runtime = await createCapabilityRuntimeFromManifest(manifest, {
    "@example/capability-fixture": {
      manifest: { name: "@example/capability-fixture", version: "1.2.0", exports: { ".": "./src/index.mjs" }, creatorWorkspaceCapability: { contractVersion: 1, id: "fixture", entry: "./src/index.mjs", requires: ["fixture.host"], provides: ["fixture.run"] } },
      module: { createCapability: async ({ services }) => ({ id: "fixture", services: { "fixture.run": () => services["fixture.host"]() } }) }
    }
  }, {
    providers: { "@example/provider-fixture": {
      manifest: { name: "@example/provider-fixture", creatorWorkspaceProvider: { contractVersion: 2, id: "provider-fixture", runtime: { contractVersion: 1, exports: ["createRuntimeServices"], provides: ["fixture.host"] } } },
      module: { createRuntimeServices: ({ config }) => ({ "fixture.host": () => config.mode }) }
    } },
    env: {}
  });
  assert.equal(await runtime.invoke("fixture.run"), "safe");
});

test("runtime rejects missing, undeclared and invalid provider services", async () => {
  const app = { creatorWorkspaceApp: { capabilities: {}, runtime: { providers: { missing: { provider: "@example/missing" } } } } };
  await assert.rejects(() => createCapabilityRuntimeFromManifest(app, {}, { providers: {} }), /Declared runtime provider package is not loaded/);
  await assert.rejects(() => createCapabilityRuntimeFromManifest({ creatorWorkspaceApp: { capabilities: {}, runtime: { providers: {} } } }, {}, { providers: { "@example/extra": { manifest: {}, module: {} } } }), /Loaded runtime provider package is not declared/);
  await assert.rejects(() => createCapabilityRuntimeFromManifest({ creatorWorkspaceApp: { capabilities: {}, runtime: { providers: { broken: { provider: "@example/broken" } } } } }, {}, {
    providers: { "@example/broken": { manifest: { name: "@example/broken", creatorWorkspaceProvider: { contractVersion: 2, id: "broken", runtime: { contractVersion: 1, exports: ["createRuntimeServices"], provides: ["expected.run"] } } }, module: { createRuntimeServices: () => ({ "unexpected.run": () => true }) } } }
  }), /services do not match metadata/);
});
