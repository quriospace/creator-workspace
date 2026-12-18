import assert from "node:assert/strict";
import test from "node:test";
import { createIdentityCapability, createIdentityClient } from "../src/index.mjs";

function createClient(overrides = {}) {
  const calls = [];
  const anonymousUser = { id: "user-123", is_anonymous: true };
  const auth = {
    async getSession() { calls.push(["getSession"]); return { data: { session: { access_token: "session" } }, error: null }; },
    async getUser() { calls.push(["getUser"]); return { data: { user: anonymousUser }, error: null }; },
    onAuthStateChange(listener) {
      calls.push(["onAuthStateChange", listener]);
      return { data: { subscription: { unsubscribe() { calls.push(["unsubscribe"]); } } }, error: null };
    },
    async signInAnonymously(input) { calls.push(["signInAnonymously", input]); return { data: { user: anonymousUser, session: { access_token: "session" } }, error: null }; },
    async signUp(input) { calls.push(["signUp", input]); return { data: { user: { id: "new-user" }, session: null }, error: null }; },
    async signInWithPassword(input) { calls.push(["signInWithPassword", input]); return { data: { user: { id: "new-user" }, session: { access_token: "signed-in" } }, error: null }; },
    async resetPasswordForEmail(email, options) { calls.push(["resetPasswordForEmail", email, options]); return { data: {}, error: null }; },
    async updateUser(input, options) {
      calls.push(["updateUser", input, options]);
      return { data: { user: { id: "user-123", is_anonymous: false, email: input.email } }, error: null };
    },
    async signOut(options) { calls.push(["signOut", options]); return { error: null }; },
    ...overrides
  };
  return { client: { auth }, calls };
}

test("requires a Supabase Auth client", () => {
  assert.throws(() => createIdentityCapability(), /requires a Supabase client/);
});

test("anonymous sign-in is opt-in and requires a fresh CAPTCHA token", async () => {
  const { client, calls } = createClient();
  const identity = createIdentityCapability({ client });
  await assert.rejects(identity.signInAnonymously("token"), /disabled/);
  const enabled = createIdentityCapability({ client, anonymousLogin: true });
  await assert.rejects(enabled.signInAnonymously(""), /CAPTCHA/);
  const result = await enabled.signInAnonymously("fresh-token");
  assert.equal(result.user.is_anonymous, true);
  assert.deepEqual(calls.at(-1), ["signInAnonymously", { options: { captchaToken: "fresh-token" } }]);
});

test("signup, password login and password reset always require CAPTCHA", async () => {
  const { client, calls } = createClient();
  const identity = createIdentityCapability({ client });
  await assert.rejects(identity.signUp({ email: "guest@example.test", password: "long-password" }), /CAPTCHA/);
  await assert.rejects(identity.signInWithPassword({ email: "guest@example.test", password: "long-password" }), /CAPTCHA/);
  await assert.rejects(identity.resetPasswordForEmail("guest@example.test"), /CAPTCHA/);
  await identity.signUp({ email: " Guest@Example.test ", password: "long-password", captchaToken: "captcha", emailRedirectTo: "https://identity.example.test/" });
  assert.deepEqual(calls.at(-1), ["signUp", {
    email: "guest@example.test",
    password: "long-password",
    options: { captchaToken: "captcha", emailRedirectTo: "https://identity.example.test/" }
  }]);
  await identity.signInWithPassword({ email: "guest@example.test", password: "short", captchaToken: "captcha" });
  assert.equal(calls.at(-1)[0], "signInWithPassword");
  assert.equal(calls.at(-1)[1].password, "short");
  await identity.resetPasswordForEmail("guest@example.test", { captchaToken: "captcha", redirectTo: "https://identity.example.test/" });
  assert.equal(calls.at(-1)[0], "resetPasswordForEmail");
  await identity.updatePassword("new-password", "captcha");
  assert.deepEqual(calls.at(-1), ["updateUser", { password: "new-password" }, { captchaToken: "captcha" }]);
});

test("exposes restored sessions, current users and removable auth-state subscriptions", async () => {
  const { client, calls } = createClient();
  const identity = createIdentityCapability({ client });
  assert.equal((await identity.getSession()).access_token, "session");
  assert.equal((await identity.getUser()).id, "user-123");
  const unsubscribe = identity.onAuthStateChange(() => {});
  assert.equal(typeof unsubscribe, "function");
  unsubscribe();
  assert.equal(calls.at(-1)[0], "unsubscribe");
});

test("account upgrade is opt-in, requires CAPTCHA and preserves the anonymous user id", async () => {
  const { client, calls } = createClient();
  const disabled = createIdentityCapability({ client });
  await assert.rejects(disabled.upgradeAnonymousWithPassword({ email: "guest@example.test", password: "long-password", captchaToken: "captcha" }), /not enabled/);
  const identity = createIdentityCapability({ client, accountUpgrade: true });
  await assert.rejects(identity.upgradeAnonymousWithPassword({ email: "guest@example.test", password: "long-password" }), /CAPTCHA/);
  const upgraded = await identity.upgradeAnonymousWithPassword({ email: "guest@example.test", password: "long-password", captchaToken: "captcha" });
  assert.equal(upgraded.id, "user-123");
  assert.deepEqual(calls.at(-1), ["updateUser", { email: "guest@example.test", password: "long-password" }, { captchaToken: "captcha" }]);
});

test("refuses to upgrade an already registered user", async () => {
  const { client } = createClient({ async getUser() { return { data: { user: { id: "registered", is_anonymous: false } }, error: null }; } });
  const identity = createIdentityCapability({ client, accountUpgrade: true });
  await assert.rejects(identity.upgradeAnonymousWithPassword({ email: "user@example.test", password: "long-password", captchaToken: "captcha" }), /Only an anonymous identity/);
});

test("propagates Supabase errors and signs out only the local central session", async () => {
  const { client, calls } = createClient();
  const identity = createIdentityCapability({ client });
  await identity.signOut();
  assert.deepEqual(calls.at(-1), ["signOut", { scope: "local" }]);
  const failed = createIdentityCapability({
    client: { auth: { async getSession() { return { data: { session: null }, error: new Error("auth unavailable") }; } } }
  });
  await assert.rejects(failed.getSession(), /auth unavailable/);
});

test("consumer identity client uses its app-local session endpoint and builds central auth URLs", async () => {
  const calls = [];
  const identity = createIdentityClient({
    identityHubUrl: "https://identity-hub.quriospace.workers.dev",
    fetcher: async (...args) => { calls.push(args); return Response.json({ user: { id: "user-123" } }); }
  });
  assert.equal((await identity.getSession()).user.id, "user-123");
  assert.equal(calls[0][0], "/api/identity/session");
  assert.equal(new URL(identity.getAuthUrl({ mode: "signup", returnTo: "https://idea-garden.quriospace.workers.dev/" })).searchParams.get("mode"), "signup");
  assert.equal(new URL(identity.getLogoutUrl("https://idea-garden.quriospace.workers.dev/")).searchParams.get("action"), "logout");
  assert.throws(() => createIdentityClient({ identityHubUrl: "http://identity.example.test" }), /HTTPS/);
});


test("consumer Worker session handler forwards only the encrypted shared cookie", async () => {
  let forwarded;
  const handler = (await import("../src/index.mjs")).createIdentitySessionHandler({
    fetcher: async (url, options) => {
      forwarded = { url: String(url), options };
      return Response.json({ user: { id: "user-123" } });
    }
  });
  const response = await handler(new Request("https://app.example.test/api/identity/session", {
    headers: { cookie: "other=ignore; cw_identity=opaque-encrypted-cookie" }
  }), { IDENTITY_SERVICE_URL: "https://identity-hub.example.test" });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.id, "user-123");
  assert.equal(forwarded.url, "https://identity-hub.example.test/api/session");
  assert.equal(forwarded.options.headers.cookie, "cw_identity=opaque-encrypted-cookie");
});

test("consumer Worker session handler returns anonymous state without an identity cookie", async () => {
  const handler = (await import("../src/index.mjs")).createIdentitySessionHandler({
    fetcher: async () => { throw new Error("must not call the hub"); }
  });
  const response = await handler(new Request("https://app.example.test/api/identity/session"), {
    IDENTITY_SERVICE_URL: "https://identity-hub.example.test"
  });
  assert.deepEqual(await response.json(), { user: null });
});
