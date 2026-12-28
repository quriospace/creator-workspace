import assert from "node:assert/strict";
import test from "node:test";
import { createSupabaseIdentityProvider } from "../src/index.mjs";
import { createSupabaseIdentityVerifier } from "../src/worker.mjs";

function createClientFixture(overrides = {}) {
  const calls = [];
  const user = { id: "user-123", email: "guest@example.test", is_anonymous: true, created_at: "2026-12-18T00:00:00Z" };
  const session = { access_token: "access-token", refresh_token: "refresh-token-abcdefghijklmnop", expires_at: 123, user };
  const auth = {
    async getSession() { calls.push(["getSession"]); return { data: { session }, error: null }; },
    async refreshSession() { calls.push(["refreshSession"]); return { data: { session }, error: null }; },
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
  assert.equal((await provider.getSession()).refreshToken, "refresh-token-abcdefghijklmnop");
  assert.deepEqual(await provider.getUser(), {
    id: "user-123",
    email: "guest@example.test",
    pendingEmail: null,
    emailConfirmedAt: null,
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
  await provider.refreshSession();
  await provider.linkAnonymousEmail({ email: "person@example.test", emailRedirectTo: "https://identity.example.test/?mode=upgrade-password" });
  await provider.signOut();
  const events = [];
  const unsubscribe = provider.onAuthStateChange((event, session) => events.push([event, session?.accessToken]));
  fixture.calls.find(call => call[0] === "onAuthStateChange")[1]("SIGNED_IN", fixture.session);
  unsubscribe();
  assert.deepEqual(events, [["SIGNED_IN", "access-token"]]);
  assert.deepEqual(fixture.calls.filter(call => call[0] === "signOut").at(-1), ["signOut", { scope: "local" }]);
  assert.deepEqual(fixture.calls.filter(call => call[0] === "updateUser")[0], [
    "updateUser", { password: "new-password-123" }, undefined
  ]);
  assert.deepEqual(fixture.calls.filter(call => call[0] === "updateUser")[1], [
    "updateUser", { email: "person@example.test" }, { emailRedirectTo: "https://identity.example.test/?mode=upgrade-password" }
  ]);
});

test("links only the email first and exposes pending confirmation without setting a password", async () => {
  const fixture = createClientFixture({
    async updateUser(attributes, options) {
      fixture.calls.push(["updateUser", attributes, options]);
      return { data: { user: { ...fixture.user, new_email: attributes.email, is_anonymous: true } }, error: null };
    }
  });
  const provider = createSupabaseIdentityProvider({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    clientFactory: () => fixture.client
  });
  const linked = await provider.linkAnonymousEmail({
    email: "person@example.test",
    emailRedirectTo: "https://identity.example.test/?mode=upgrade-password"
  });
  assert.equal(linked.id, "user-123");
  assert.equal(linked.isAnonymous, true);
  assert.equal(linked.pendingEmail, "person@example.test");
  const update = fixture.calls.find(call => call[0] === "updateUser");
  assert.deepEqual(update[1], { email: "person@example.test" });
  assert.equal(update[1].password, undefined);
});

test("explains password reuse without suggesting that the guest identity was lost", async () => {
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
    provider.updatePassword("previous-password"),
    /already been used on this account.*skip this step if you already set it earlier/
  );
});

test("translates email rate limits into a wait-and-retry instruction", async () => {
  const fixture = createClientFixture({
    async resetPasswordForEmail() {
      return { data: null, error: new Error("Email rate limit exceeded") };
    }
  });
  const provider = createSupabaseIdentityProvider({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    clientFactory: () => fixture.client
  });
  await assert.rejects(
    provider.resetPasswordForEmail("person@example.test", { captchaToken: "captcha" }),
    /Too many authentication emails have been requested.*Wait a while/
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
    pendingEmail: null,
    emailConfirmedAt: null,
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


test("worker verifier reports actionable configuration hints for missing or malformed provider URLs", async () => {
  for (const url of ["", "not a valid URL"]) {
    let fetchCalled = false;
    const verifier = createSupabaseIdentityVerifier({
      url,
      publishableKey: "publishable-key",
      fetcher: async () => {
        fetchCalled = true;
        throw new Error("unexpected network request");
      }
    });

    await assert.rejects(verifier.verifyAccessToken("access-token"), error => {
      assert.equal(error.diagnostic.stage, "configuration");
      assert.match(error.diagnostic.configurationHint, /IDENTITY_PROVIDER_URL/);
      if (url) assert.equal(error.diagnostic.causeCode, "ERR_INVALID_URL");
      return true;
    });
    assert.equal(fetchCalled, false);
  }
});


test("worker verifier refreshes an expired session using the rotated refresh token", async () => {
  let request;
  const verifier = createSupabaseIdentityVerifier({
    url: "https://project.supabase.co",
    publishableKey: "publishable-key",
    fetcher: async (url, options) => {
      request = { url: String(url), options };
      return Response.json({
        access_token: "new-access-token",
        refresh_token: "new-refresh-token",
        user: { id: "user-123", email: "person@example.test", is_anonymous: false }
      });
    }
  });
  const refreshed = await verifier.refreshSession("old-refresh-token");
  assert.equal(request.url, "https://project.supabase.co/auth/v1/token?grant_type=refresh_token");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.apikey, "publishable-key");
  assert.deepEqual(JSON.parse(request.options.body), { refresh_token: "old-refresh-token" });
  assert.deepEqual(refreshed, {
    accessToken: "new-access-token",
    refreshToken: "new-refresh-token",
    user: {
      id: "user-123", email: "person@example.test", pendingEmail: null,
      emailConfirmedAt: null, isAnonymous: false, createdAt: null, displayName: null
    }
  });
});
