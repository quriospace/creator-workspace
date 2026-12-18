import assert from "node:assert/strict";
import test from "node:test";
import { createIdentityCapability } from "../src/index.mjs";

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
    async signInAnonymously(input) {
      calls.push(["signInAnonymously", input]);
      return { data: { user: anonymousUser, session: { access_token: "session" } }, error: null };
    },
    async updateUser(input) {
      calls.push(["updateUser", input]);
      return { data: { user: { id: "user-123", is_anonymous: false, email: input.email } }, error: null };
    },
    async signOut() { calls.push(["signOut"]); return { error: null }; },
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
  await assert.rejects(enabled.signInAnonymously(""), /fresh CAPTCHA token/);
  const result = await enabled.signInAnonymously("fresh-token");
  assert.equal(result.user.is_anonymous, true);
  assert.deepEqual(calls.at(-1), ["signInAnonymously", { options: { captchaToken: "fresh-token" } }]);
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

test("account upgrade is opt-in and preserves the anonymous user id", async () => {
  const { client, calls } = createClient();
  const disabled = createIdentityCapability({ client });
  await assert.rejects(
    disabled.upgradeAnonymousWithPassword({ email: "guest@example.test", password: "long-password" }),
    /not enabled/
  );
  const identity = createIdentityCapability({ client, accountUpgrade: true });
  await assert.rejects(identity.upgradeAnonymousWithPassword({ email: "guest@example.test", password: "short" }), /at least 8/);
  const upgraded = await identity.upgradeAnonymousWithPassword({ email: "guest@example.test", password: "long-password" });
  assert.equal(upgraded.id, "user-123");
  assert.deepEqual(calls.at(-1), ["updateUser", { email: "guest@example.test", password: "long-password" }]);
});

test("refuses to upgrade an already registered user", async () => {
  const { client } = createClient({
    async getUser() { return { data: { user: { id: "registered", is_anonymous: false } }, error: null }; }
  });
  const identity = createIdentityCapability({ client, accountUpgrade: true });
  await assert.rejects(
    identity.upgradeAnonymousWithPassword({ email: "user@example.test", password: "long-password" }),
    /Only an anonymous identity/
  );
});

test("propagates Supabase errors and supports sign-out", async () => {
  const { client, calls } = createClient();
  const identity = createIdentityCapability({ client });
  await identity.signOut();
  assert.equal(calls.at(-1)[0], "signOut");
  const failed = createIdentityCapability({
    client: { auth: { async getSession() { return { data: { session: null }, error: new Error("auth unavailable") }; } } }
  });
  await assert.rejects(failed.getSession(), /auth unavailable/);
});
