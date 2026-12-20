import assert from "node:assert/strict";
import test from "node:test";
import { createRuntimeServices } from "../src/index.mjs";

const response = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  async json() { return payload; }
});
function createSiteverify({ secret, fetcher } = {}) {
  return createRuntimeServices({
    config: { secretEnv: "TURNSTILE_SECRET" },
    env: { TURNSTILE_SECRET: secret },
    fetcher
  })["turnstile.siteverify"];
}

test("posts token and secret only to Cloudflare Siteverify and allowlists its response", async () => {
  let call;
  const siteverify = createSiteverify({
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

test("classifies expiry separately and preserves only safe provider failure categories", async () => {
  const expired = createSiteverify({
    secret: "secret",
    fetcher: async () => response({ success: false, "error-codes": ["timeout-or-duplicate"] })
  });
  assert.deepEqual(await expired({ token: "token" }), {
    success: false, action: null, hostname: null, expired: true
  });
  const failures = new Map([
    ["internal-error", "provider-internal-error"],
    ["missing-input-secret", "missing-secret"],
    ["invalid-input-secret", "invalid-secret"],
    ["bad-request", "provider-rejected-request"]
  ]);
  for (const [code, reason] of failures) {
    const siteverify = createSiteverify({
      secret: "secret", fetcher: async () => response({ success: false, "error-codes": [code] })
    });
    assert.deepEqual(await siteverify({ token: "token" }), { status: "unavailable", reason });
  }
});

test("classifies network, HTTP and malformed provider responses without exposing details", async () => {
  const cases = [
    [async () => { throw new Error("secret/raw response detail"); }, "fetch-error"],
    [async () => { throw new TypeError("fetch failed"); }, "fetch-type-error"],
    [async () => { const error = new Error("timed out"); error.name = "TimeoutError"; throw error; }, "fetch-timeout"],
    [async () => { const error = new Error("aborted"); error.name = "AbortError"; throw error; }, "fetch-aborted"],
    [async () => response({}, 502), "http-error"],
    [async () => response(null), "invalid-response"],
    [async () => response({ success: "yes" }), "invalid-response"]
  ];
  for (const [fetcher, reason] of cases) {
    const siteverify = createSiteverify({ secret: "secret", fetcher });
    assert.deepEqual(await siteverify({ token: "token" }), { status: "unavailable", reason });
  }
  assert.deepEqual(
    await createSiteverify({ fetcher: async () => { throw new Error("must not call"); } })({ token: "token" }),
    { status: "unavailable", reason: "missing-secret" }
  );
  await assert.rejects(() => createSiteverify({ secret: "secret" })({ token: " " }), /Invalid/);
});

test("runtime factory maps a declared secret binding into the Siteverify service", async () => {
  let posted;
  const services = createRuntimeServices({
    config: { secretEnv: "TURNSTILE_SECRET_KEY" },
    env: { TURNSTILE_SECRET_KEY: "runtime-secret" },
    fetcher: async (_url, options) => { posted = Object.fromEntries(options.body); return response({ success: true, action: "submit", hostname: "example.test" }); }
  });
  const result = await services["turnstile.siteverify"]({ token: "opaque-token" });
  assert.equal(result.success, true);
  assert.deepEqual(posted, { secret: "runtime-secret", response: "opaque-token" });
  assert.throws(() => createRuntimeServices({ config: { secretEnv: "bad-name" }, env: {} }), /secretEnv/);
});
