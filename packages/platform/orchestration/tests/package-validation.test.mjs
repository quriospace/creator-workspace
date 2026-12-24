import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { validatePackages } from "../src/index.mjs";
import { createPlatformEventBus } from "@creator-workspace/platform-contracts";

const workspaceRoot = path.resolve(import.meta.dirname, "../../../..");

test("orchestration validation can validate package declarations without executing package scripts", async () => {
  const result = await validatePackages({ workspaceRoot, contractsOnly: true });
  assert.equal(result.contractsOnly, true);
  assert.ok(result.packages.length >= 20);
});

test("orchestration validation rejects unsupported groups and ambiguous full/package targeting", async () => {
  await assert.rejects(validatePackages({ workspaceRoot, group: "unknown" }), /Unknown validation group: unknown/);
  await assert.rejects(validatePackages({ workspaceRoot, packageId: "@example/package", runAllPackages: true }), /mutually exclusive/);
  await assert.rejects(validatePackages({ workspaceRoot, scope: "changed" }), /requires exact base\/head revisions/);
  await assert.rejects(validatePackages({ workspaceRoot, base: "abc", head: "def" }), /only supported with changed scope/);
});

test("package validation emits package-scoped events and strips deployment credentials", async () => {
  const events = createPlatformEventBus(), received = [], calls = [];
  events.subscribe(event => received.push(event));
  const environment = { PATH: "/bin", HOME: "/tmp", IDENTITY_PROVIDER_URL: "https://must-not-be-inherited.example", CLOUDFLARE_API_TOKEN: "must-not-be-inherited" };
  await validatePackages({
    workspaceRoot, packageId: "@creator-workspace/app-identity-hub", group: "must", environment, events,
    runner: (command, args, options) => {
      calls.push({ command, args, environment: options.env, stdio: options.stdio });
      return { status: 0, stdout: "test output", stderr: "" };
    }
  });
  assert.ok(received.some(event => event.type === "validation.package.started" && event.data.packageId === "@creator-workspace/app-identity-hub"));
  assert.ok(received.some(event => event.type === "validation.check.output" && event.data.stream === "stdout"));
  assert.ok(received.some(event => event.type === "validation.package.completed"));
  assert.ok(received.some(event => event.type === "validation.completed"));
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.environment.IDENTITY_PROVIDER_URL, undefined);
    assert.equal(call.environment.CLOUDFLARE_API_TOKEN, undefined);
    assert.equal(call.environment.NODE_ENV, "test");
    assert.deepEqual(call.stdio, ["ignore", "pipe", "pipe"]);
  }
  events.close();
});


test("contracts-only validation emits package lifecycle events without executing scripts", async () => {
  const events = createPlatformEventBus();
  const received = [];
  events.subscribe(event => received.push(event));
  const result = await validatePackages({
    workspaceRoot,
    contractsOnly: true,
    events
  });
  assert.equal(result.contractsOnly, true);
  assert.ok(received.some(event => event.type === "validation.package.started"));
  assert.ok(received.some(event => event.type === "validation.package.completed"));
  assert.equal(received.at(-1).type, "validation.completed");
  events.close();
});
