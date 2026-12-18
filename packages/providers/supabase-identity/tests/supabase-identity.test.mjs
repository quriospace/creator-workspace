import assert from "node:assert/strict";
import test from "node:test";
import { createSupabaseIdentityProvider } from "../src/index.mjs";
import { createSupabaseIdentityVerifier } from "../src/worker.mjs";

function createClientFixture(overrides = {}) {
  const calls = [];
  const user = { id: "user-123", email: "guest@example.test", is_anonymous: true, created_at: "2026-12-18T00:00:00Z" };
  const session = { access_token: "access-token", expires_at: 123, user };
  const auth = {
    async getSession() { calls.push(["getSession"]); return { data: { session }, error: null }; },
    async getUser() { calls.push(["getUser"]); return { data: { user }, error: null }; },
    onAuthStateChange(listener) {
      calls.push(["onAuthStateChange", listener]);
      return { data: { subscription: { unsubscribe() { calls.push(["unsubscribe"]); } } }, error: null };
    },
    async signInAnonymously(input) { calls.push(["signInAnonymously", input]); return { data: { user, session }, error: null }; },
    async signUp(input) { calls.push(["signUp", input]); return { data: { user, session: null }, error: null }; },
    async signInWithPassword(input) { calls.push(["signInWithPassword", input]); return { data: { user, session }, error: null }; },
    async resetPasswordForEmail(email, options) { calls.push(["resetPasswordForEmail", email, options]); return { data: {}, error: null }; },
    async updateUser(input, options) { calls.push(["updateUser", input, options]); return { data: { user: { ...user, is_anonymous: false, ...input } }, error: null }; },
    async signOut(options) { calls.push(["signOut", options]); return { data: {}, error: null }; },
    ...overrides
  };
  return { client: { auth }, calls, user, session };
}

test("constructs the SDK client inside the provider and exposes normalized identity sessions", async () => {
  const fixture = createClientFixture();
  let options;
  const provider = createSupabaseIdentityProvider({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    clientFactory: (_url, _key, input) => { options = input; return fixture.client; }
  });
  assert.equal((await provider.getSession()).accessToken, "access-token");
  assert.deepEqual(await provider.getUser(), {
    id: "user-123",
    email: "guest@example.test",
    isAnonymous: true,
    createdAt: "2026-12-18T00:00:00Z",
    displayName: null
  });
  assert.deepEqual(options.auth, {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce"
  });
});

test("maps auth operations and auth-state sessions to the provider-neutral contract", async () => {
  const fixture = createClientFixture();
  const provider = createSupabaseIdentityProvider({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    clientFactory: () => fixture.client
  });
  const anonymous = await provider.signInAnonymously({ captchaToken: "captcha" });
  assert.equal(anonymous.user.isAnonymous, true);
  assert.equal(anonymous.session.accessToken, "access-token");
  await provider.signUp({ email: "person@example.test", password: "password-123", captchaToken: "captcha", emailRedirectTo: "https://identity.example.test/" });
  await provider.signInWithPassword({ email: "person@example.test", password: "password-123", captchaToken: "captcha" });
  await provider.resetPasswordForEmail("person@example.test", { captchaToken: "captcha", redirectTo: "https://identity.example.test/recovery" });
  await provider.updatePassword("new-password-123", "captcha");
  await provider.upgradeAnonymousWithPassword({ email: "person@example.test", password: "new-password-123", captchaToken: "captcha" });
  await provider.signOut();
  const events = [];
  const unsubscribe = provider.onAuthStateChange((event, session) => events.push([event, session?.accessToken]));
  fixture.calls.find(call => call[0] === "onAuthStateChange")[1]("SIGNED_IN", fixture.session);
  unsubscribe();
  assert.deepEqual(events, [["SIGNED_IN", "access-token"]]);
  assert.deepEqual(fixture.calls.filter(call => call[0] === "signOut").at(-1), ["signOut", { scope: "local" }]);
  assert.deepEqual(fixture.calls.filter(call => call[0] === "updateUser")[0], [
    "updateUser", { password: "new-password-123" }, { captchaToken: "captcha" }
  ]);
  assert.deepEqual(fixture.calls.filter(call => call[0] === "updateUser")[1], [
    "updateUser", { email: "person@example.test", password: "new-password-123" }, { captchaToken: "captcha" }
  ]);
});

test("turns password-reuse errors into safe actionable guidance without changing the guest identity", async () => {
  const fixture = createClientFixture({
    async updateUser() {
      return { data: null, error: new Error("New password should be different from the old password.") };
    }
  });
  const provider = createSupabaseIdentityProvider({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    clientFactory: () => fixture.client
  });
  await assert.rejects(
    provider.upgradeAnonymousWithPassword({ email: "person@example.test", password: "password-123", captchaToken: "captcha" }),
    /Choose a new password different from the password already set/
  );
});

test("requires an HTTPS provider URL and publishable key", () => {
  assert.throws(() => createSupabaseIdentityProvider({ url: "http://project.supabase.co", publishableKey: "key" }), /HTTPS/);
  assert.throws(() => createSupabaseIdentityProvider({ url: "https://project.supabase.co" }), /publishable key/);
});

test("worker verifier validates access tokens and returns a provider-neutral user", async () => {
  let request;
  const verifier = createSupabaseIdentityVerifier({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    fetcher: async (url, options) => {
      request = { url: String(url), options };
      return Response.json({ id: "user-123", email: "person@example.test", is_anonymous: false, user_metadata: { full_name: "Person" } });
    }
  });
  const user = await verifier.verifyAccessToken("access-token");
  assert.equal(verifier.origin, "https://project.supabase.co");
  assert.deepEqual(user, {
    id: "user-123",
    email: "person@example.test",
    isAnonymous: false,
    createdAt: null,
    displayName: "Person"
  });
  assert.equal(request.url, "https://project.supabase.co/auth/v1/user");
  assert.equal(request.options.headers.authorization, "Bearer access-token");
  assert.equal(request.options.redirect, "manual");
});

test("worker verifier distinguishes invalid tokens from sanitized provider outages", async () => {
  const invalid = createSupabaseIdentityVerifier({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    fetcher: async () => Response.json({}, { status: 401 })
  });
  assert.equal(await invalid.verifyAccessToken("expired-token"), null);
  const secret = "do-not-leak-access-token-or-key";
  const cause = Object.assign(new Error(secret), { code: "ECONNRESET" });
  const failed = createSupabaseIdentityVerifier({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    fetcher: async () => { throw Object.assign(new TypeError(secret), { cause }); }
  });
  await assert.rejects(failed.verifyAccessToken("access-token"), error => {
    assert.deepEqual(error.diagnostic, {
      stage: "fetch",
      errorType: "TypeError",
      causeType: "Error",
      causeCode: "ECONNRESET",
      failureKind: "connection",
      httpStatus: null,
      providerHost: "project.supabase.co"
    });
    assert.equal(JSON.stringify(error.diagnostic).includes(secret), false);
    return true;
  });
});

test("worker verifier treats provider HTTP outages as outages rather than expired sessions", async () => {
  const verifier = createSupabaseIdentityVerifier({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    fetcher: async () => Response.json({ error: "temporarily unavailable" }, { status: 503 })
  });
  await assert.rejects(verifier.verifyAccessToken("access-token"), error => {
    assert.equal(error.diagnostic.stage, "response");
    assert.equal(error.diagnostic.httpStatus, 503);
    assert.equal(error.diagnostic.providerHost, "project.supabase.co");
    return true;
  });
});

test("worker verifier refuses redirects without exposing the redirect target", async () => {
  const verifier = createSupabaseIdentityVerifier({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    fetcher: async () => new Response(null, { status: 307, headers: { location: "https://unexpected.example/" } })
  });
  await assert.rejects(verifier.verifyAccessToken("access-token"), error => {
    assert.equal(error.diagnostic.stage, "redirect");
    assert.equal(error.diagnostic.httpStatus, 307);
    assert.equal(JSON.stringify(error.diagnostic).includes("unexpected.example"), false);
    return true;
  });
});
