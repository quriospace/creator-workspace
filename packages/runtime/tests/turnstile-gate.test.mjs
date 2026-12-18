import assert from "node:assert/strict";
import test from "node:test";
import { createTurnstileGate } from "@creator-workspace/runtime";

const env = {
  siteKey: "public-site-key",
  sessionSecret: "session-secret-that-is-at-least-32-characters",
  applicationId: "idea-garden"
};
const request = (path = "/", options = {}) => new Request("https://example.test" + path, options);

test("redirects unauthenticated page requests to the shared challenge page", async () => {
  const gate = createTurnstileGate({ ...env, verify: async () => ({ status: "verified" }) });
  const response = await gate(request("/garden?tab=1"));
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("location"), "https://example.test/_platform/turnstile/challenge?return=%2Fgarden%3Ftab%3D1");
  const page = await gate(request("/_platform/turnstile/challenge?return=%2Fgarden"));
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /public-site-key/);
  assert.match(html, /project_access/);
});

test("verification issues a signed HttpOnly session and that session gates protected requests", async () => {
  let submitted;
  const gate = createTurnstileGate({
    ...env,
    verify: async input => { submitted = input; return { status: "verified" }; },
    now: () => 1_800_000_000_000
  });
  const verified = await gate(request("/_platform/turnstile/verify", {
    method: "POST",
    headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ token: "opaque-token", action: "attacker-controlled" })
  }));
  assert.equal(verified.status, 204);
  assert.deepEqual(submitted, { token: "opaque-token", action: "project_access", hostname: "example.test" });
  const cookie = verified.headers.get("set-cookie");
  assert.match(cookie, /^__Host-cw-idea-garden=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  const api = await gate(request("/api/private", { headers: { cookie: cookie.split(";")[0] } }));
  assert.equal(api, null);
  const wrongHost = await gate(new Request("https://other.test/api/private", { headers: { cookie: cookie.split(";")[0] } }));
  assert.equal(wrongHost.status, 403);
});

test("rejects invalid, expired and unavailable tokens without issuing a session", async () => {
  for (const [result, status] of [
    [{ status: "rejected", reason: "expired" }, 403],
    [{ status: "unavailable" }, 503]
  ]) {
    const gate = createTurnstileGate({ ...env, verify: async () => result });
    const response = await gate(request("/_platform/turnstile/verify", {
      method: "POST",
      headers: { origin: "https://example.test", "content-type": "application/json" },
      body: JSON.stringify({ token: "token" })
    }));
    assert.equal(response.status, status);
    assert.equal(response.headers.has("set-cookie"), false);
  }
});

test("reports only a safe unavailable category to the server callback", async () => {
  let diagnostic;
  const gate = createTurnstileGate({
    ...env,
    verify: async () => ({ status: "unavailable", reason: "invalid-secret" }),
    onVerificationUnavailable: reason => { diagnostic = reason; }
  });
  const response = await gate(request("/_platform/turnstile/verify", {
    method: "POST",
    headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ token: "opaque-token" })
  }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Verification is temporarily unavailable." });
  assert.equal(diagnostic, "invalid-secret");
});

test("enforces same-origin JSON and bounded verification bodies", async () => {
  const gate = createTurnstileGate({ ...env, verify: async () => ({ status: "verified" }) });
  const crossOrigin = await gate(request("/_platform/turnstile/verify", {
    method: "POST", headers: { origin: "https://attacker.test", "content-type": "application/json" }, body: "{}"
  }));
  assert.equal(crossOrigin.status, 403);
  const wrongType = await gate(request("/_platform/turnstile/verify", {
    method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain" }, body: "{}"
  }));
  assert.equal(wrongType.status, 400);
  const tooLarge = await gate(request("/_platform/turnstile/verify", {
    method: "POST", headers: { origin: "https://example.test", "content-type": "application/json" }, body: "x".repeat(8193)
  }));
  assert.equal(tooLarge.status, 400);
});

test("fails closed when any runtime configuration is missing and permits health checks", async () => {
  const missingSiteKey = createTurnstileGate({ ...env, siteKey: "", verify: async () => ({ status: "verified" }) });
  const missingSiteverify = createTurnstileGate({ ...env, siteverifyConfigured: false, verify: async () => ({ status: "verified" }) });
  assert.equal(await missingSiteKey(request("/health")), null);
  assert.equal((await missingSiteKey(request("/"))).status, 503);
  assert.equal((await missingSiteverify(request("/"))).status, 503);
});

test("reports missing and invalid runtime configuration using safe categories", async () => {
  const diagnostics = [];
  const gate = createTurnstileGate({
    ...env,
    siteKey: "",
    siteverifyConfigured: false,
    sessionSecret: "short",
    verify: async () => ({ status: "verified" }),
    onConfigurationUnavailable: reasons => diagnostics.push(reasons)
  });
  const response = await gate(request("/"));
  assert.equal(response.status, 503);
  assert.deepEqual(diagnostics, [[
    "missing-site-key",
    "missing-secret",
    "invalid-session-secret"
  ]]);
});

test("reports rejected verification reasons without exposing token data", async () => {
  let diagnostic;
  const gate = createTurnstileGate({
    ...env,
    verify: async () => ({ status: "rejected", reason: "hostname-mismatch" }),
    onVerificationRejected: reason => { diagnostic = reason; }
  });
  const response = await gate(request("/_platform/turnstile/verify", {
    method: "POST",
    headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ token: "private-token" })
  }));
  assert.equal(response.status, 403);
  assert.equal(diagnostic, "hostname-mismatch");
});

test("does not let a return URL escape the application origin", async () => {
  const gate = createTurnstileGate({ ...env, verify: async () => ({ status: "verified" }) });
  const response = await gate(request("/_platform/turnstile/challenge?return=%2F%2Fevil.test"));
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /evil\.test/);
});
