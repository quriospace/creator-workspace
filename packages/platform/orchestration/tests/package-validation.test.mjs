import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { validatePackages } from "../src/index.mjs";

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

test("package validation separates package and script output and strips deployment credentials", async () => {
  const writes = [];
  const calls = [];
  const environment = {
    PATH: "/bin",
    HOME: "/tmp",
    IDENTITY_PROVIDER_URL: "https://must-not-be-inherited.example",
    CLOUDFLARE_API_TOKEN: "must-not-be-inherited"
  };
  await validatePackages({
    workspaceRoot,
    packageId: "@creator-workspace/app-identity-hub",
    group: "must",
    environment,
    output: { write: value => writes.push(value) },
    runner: (command, args, options) => {
      calls.push({ command, args, environment: options.env });
      return { status: 0 };
    }
  });
  const output = writes.join("");
  assert.match(output, /\[1\/1\] @creator-workspace\/app-identity-hub/);
  assert.match(output, /@creator-workspace\/app-identity-hub :: test/);
  assert.match(output, /@creator-workspace\/app-identity-hub :: build/);
  assert.match(output, /\[PASS\] @creator-workspace\/app-identity-hub/);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.environment.IDENTITY_PROVIDER_URL, undefined);
    assert.equal(call.environment.CLOUDFLARE_API_TOKEN, undefined);
    assert.equal(call.environment.NODE_ENV, "test");
  }
});
