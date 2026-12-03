import assert from "node:assert/strict";
import test from "node:test";

import { verifyBearerToken } from "../src/bearer";

const token = "a-long-test-token-with-enough-entropy-for-testing";

test("accepts the configured bearer token", async () => {
  assert.equal(
    await verifyBearerToken(`Bearer ${token}`, token),
    true,
  );
});

test("rejects a different bearer token", async () => {
  assert.equal(
    await verifyBearerToken("Bearer incorrect-token", token),
    false,
  );
});

test("rejects missing and malformed authorization headers", async () => {
  assert.equal(await verifyBearerToken(null, token), false);
  assert.equal(await verifyBearerToken(token, token), false);
  assert.equal(await verifyBearerToken("Basic abc", token), false);
});

test("fails closed when the Worker secret is not configured", async () => {
  assert.equal(
    await verifyBearerToken(`Bearer ${token}`, undefined),
    "not-configured",
  );
});
