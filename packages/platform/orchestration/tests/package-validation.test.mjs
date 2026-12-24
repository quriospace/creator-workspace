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
});

test("default validation runs mandatory checks for every package with a sanitized environment", async () => {
  const events = createPlatformEventBus(), received = [], calls = [];
  events.subscribe(event => received.push(event));
  const environment = { PATH: "/bin", HOME: "/tmp", IDENTITY_PROVIDER_URL: "https://must-not-be-inherited.example", CLOUDFLARE_API_TOKEN: "must-not-be-inherited" };
  const result = await validatePackages({
    workspaceRoot, environment, events,
    runner: (command, args, options) => {
      calls.push({ command, args, environment: options.env, stdio: options.stdio });
      return { status: 0, stdout: "test output", stderr: "" };
    }
  });
  assert.equal(received.find(event => event.type === "validation.started").data.group, "must");
  assert.equal(received.find(event => event.type === "validation.started").data.packageCount, result.selected.length);
  assert.ok(result.selected.length >= 20);
  for (const record of result.selected) assert.ok(record.validation.groups.must.every(script => !/browser|live/i.test(script)), record.relative);
  assert.ok(received.some(event => event.type === "validation.package.started"));
  assert.ok(received.some(event => event.type === "validation.check.output" && event.data.stream === "stdout"));
  assert.ok(received.some(event => event.type === "validation.package.completed"));
  assert.ok(received.some(event => event.type === "validation.completed"));
  assert.ok(calls.length > result.selected.length);
  const isolatedSetup = calls.find(call => call.args.includes("setup:dependencies"));
  assert.ok(isolatedSetup, "declared isolated tool dependency setup runs before package checks");
  assert.equal(isolatedSetup.environment.CLOUDFLARE_API_TOKEN, undefined);
  const allCalls = [];
  const allResult = await validatePackages({
    workspaceRoot, group: "all", environment,
    runner: (command, args) => { allCalls.push(args.at(-1)); return { status: 0, stdout: "", stderr: "" }; }
  });
  assert.equal(allResult.group, "all");
  assert.ok(allCalls.length >= calls.length);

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


test("package validation uses the shared Windows command-shim runner", async () => {
  const calls = [];
  await validatePackages({
    workspaceRoot,
    platform: "win32",
    runner: (command, args, options) => {
      calls.push({ command, args, options });
      return { status: 0, stdout: "", stderr: "" };
    }
  });
  assert.ok(calls.length > 0);
  assert.ok(calls.every(call => call.options.shell === true));
  assert.ok(calls.every(call => call.command === "npm"));
});

test("package validation disables command shims on non-Windows platforms", async () => {
  const calls = [];
  await validatePackages({
    workspaceRoot,
    platform: "linux",
    runner: (command, args, options) => {
      calls.push(options);
      return { status: 0, stdout: "", stderr: "" };
    }
  });
  assert.ok(calls.length > 0);
  assert.ok(calls.every(options => options.shell === false));
});
