import assert from "node:assert/strict";
import test from "node:test";
import { createCapability } from "@creator-workspace/capability-turnstile";

const input = { token: "opaque-token", action: "project_access", hostname: "example.test" };
const success = { success: true, action: "project_access", hostname: "example.test", expired: false };
async function verifyWith(siteverify) {
  const capability = await createCapability({ services: { "turnstile.siteverify": siteverify } });
  return capability.services["turnstile.verify"];
}

test("requires its narrow host service", async () => {
  await assert.rejects(() => createCapability({ services: {} }), /requires turnstile\.siteverify/);
});
test("verifies only successful results with exact action and hostname", async () => {
  const verify = await verifyWith(async () => success);
  assert.deepEqual(await verify(input), { status: "verified" });
});
test("rejects invalid input before calling the host service", async () => {
  let calls = 0;
  const verify = await verifyWith(async () => { calls++; return success; });
  for (const token of ["", " ", "x".repeat(2049), null]) {
    assert.deepEqual(await verify({ ...input, token }), { status: "rejected", reason: "invalid-token" });
  }
  assert.deepEqual(await verify({ ...input, action: "bad action" }), { status: "rejected", reason: "invalid-action" });
  assert.deepEqual(await verify({ ...input, hostname: "https://example.test" }), { status: "rejected", reason: "invalid-hostname" });
  assert.equal(calls, 0);
});
test("distinguishes expired tokens and action/hostname mismatches", async () => {
  assert.deepEqual(await (await verifyWith(async () => ({ success: false, expired: true })))(input), { status: "rejected", reason: "expired" });
  assert.deepEqual(await (await verifyWith(async () => ({ ...success, action: "other" })))(input), { status: "rejected", reason: "action-mismatch" });
  assert.deepEqual(await (await verifyWith(async () => ({ ...success, hostname: "other.test" })))(input), { status: "rejected", reason: "hostname-mismatch" });
});
test("normalizes host-service failures and malformed results to unavailable", async () => {
  assert.deepEqual(await (await verifyWith(async () => { throw new Error("private detail"); }))(input), { status: "unavailable", reason: "provider-error" });
  assert.deepEqual(await (await verifyWith(async () => ({ status: "unavailable", reason: "invalid-secret" })))(input), { status: "unavailable", reason: "invalid-secret" });
  assert.deepEqual(await (await verifyWith(async () => ({ status: "unavailable", reason: "secret-value-must-not-propagate" })))(input), { status: "unavailable", reason: "provider-error" });
  assert.deepEqual(await (await verifyWith(async () => ({ success: "yes" })))(input), { status: "unavailable", reason: "provider-error" });
});
