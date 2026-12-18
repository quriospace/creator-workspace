import assert from "node:assert/strict";
import test from "node:test";
import { createSiteverifyHostService } from "@creator-workspace/provider-cloudflare-turnstile";

const response = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  async json() { return payload; }
});

test("posts token and secret only to Cloudflare Siteverify and allowlists its response", async () => {
  let call;
  const siteverify = createSiteverifyHostService({
    secret: "server-secret",
    fetcher: async (...args) => {
      call = args;
      return response({ success: true, action: "project_access", hostname: "example.test", token: "private", extra: "private" });
    }
  });
  assert.deepEqual(await siteverify({ token: "opaque-token" }), {
    success: true, action: "project_access", hostname: "example.test", expired: false
  });
  assert.equal(call[0], "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.equal(call[1].method, "POST");
  assert.equal(call[1].redirect, "error");
  assert.deepEqual(Object.fromEntries(call[1].body), { secret: "server-secret", response: "opaque-token" });
  assert.ok(call[1].signal);
});

test("classifies expiry separately and normalizes provider failures", async () => {
  const expired = createSiteverifyHostService({
    secret: "secret",
    fetcher: async () => response({ success: false, "error-codes": ["timeout-or-duplicate"] })
  });
  assert.deepEqual(await expired({ token: "token" }), {
    success: false, action: null, hostname: null, expired: true
  });
  for (const code of ["internal-error", "missing-input-secret", "invalid-input-secret", "bad-request"]) {
    await assert.rejects(() => createSiteverifyHostService({
      secret: "secret", fetcher: async () => response({ success: false, "error-codes": [code] })
    })({ token: "token" }), /unavailable/);
  }
});

test("fails closed for missing secrets, invalid tokens, network, HTTP and malformed responses", async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return response({ success: true }); };
  await assert.rejects(() => createSiteverifyHostService({ fetcher })({ token: "token" }), /not configured/);
  await assert.rejects(() => createSiteverifyHostService({ secret: "secret", fetcher })({ token: " " }), /Invalid/);
  assert.equal(calls, 0);
  await assert.rejects(() => createSiteverifyHostService({
    secret: "secret", fetcher: async () => { throw new Error("raw detail"); }
  })({ token: "token" }), /unavailable/);
  await assert.rejects(() => createSiteverifyHostService({
    secret: "secret", fetcher: async () => response({}, 502)
  })({ token: "token" }), /unavailable/);
  await assert.rejects(() => createSiteverifyHostService({
    secret: "secret", fetcher: async () => response(null)
  })({ token: "token" }), /invalid response/);
});
