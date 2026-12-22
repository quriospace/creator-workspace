import assert from "node:assert/strict";
import test from "node:test";
import { createIdentityCapability, createIdentityClient } from "@creator-workspace/identity";

function createProvider(overrides = {}) {
  const calls = [];
  const anonymousUser = { id: "user-123", email: null, isAnonymous: true, createdAt: null, displayName: null };
  const session = { accessToken: "access-token", user: anonymousUser };
  const provider = {
    async getSession() { calls.push(["getSession"]); return session; },
    async refreshSession() { calls.push(["refreshSession"]); return session; },
    async getUser() { calls.push(["getUser"]); return anonymousUser; },
    onAuthStateChange(listener) { calls.push(["onAuthStateChange", listener]); return () => calls.push(["unsubscribe"]); },
    async signInAnonymously(input) { calls.push(["signInAnonymously", input]); return { user: anonymousUser, session }; },
    async signUp(input) { calls.push(["signUp", input]); return { user: { id: "new-user" }, session: null }; },
    async signInWithPassword(input) { calls.push(["signInWithPassword", input]); return { user: { id: "new-user" }, session }; },
    async resetPasswordForEmail(email, options) { calls.push(["resetPasswordForEmail", email, options]); return {}; },
    async updatePassword(password, captchaToken) { calls.push(["updatePassword", password, captchaToken]); return {}; },
    async linkAnonymousEmail(input) { calls.push(["linkAnonymousEmail", input]); return { ...anonymousUser, pendingEmail: input.email }; },
    async signOut() { calls.push(["signOut"]); },
    ...overrides
  };
  return { provider, calls, anonymousUser, session };
}

test("requires a provider implementing the neutral identity auth contract", () => {
  assert.throws(() => createIdentityCapability(), /provider implementing the identity auth contract/);
  assert.throws(() => createIdentityCapability({ provider: {} }), /provider implementing the identity auth contract/);
});

test("anonymous sign-in is opt-in and requires a fresh CAPTCHA token", async () => {
  const { provider, calls } = createProvider();
  const identity = createIdentityCapability({ provider });
  await assert.rejects(identity.signInAnonymously("token"), /disabled/);
  const enabled = createIdentityCapability({ provider, anonymousLogin: true });
  await assert.rejects(enabled.signInAnonymously(""), /security check/);
  const result = await enabled.signInAnonymously("fresh-token");
  assert.equal(result.user.isAnonymous, true);
  assert.deepEqual(calls.at(-1), ["signInAnonymously", { captchaToken: "fresh-token" }]);
});

test("signup, password login and password reset require CAPTCHA and normalize email", async () => {
  const { provider, calls } = createProvider();
  const identity = createIdentityCapability({ provider });
  await assert.rejects(identity.signUp({ email: "guest@example.test", password: "long-password" }), /security check/);
  await assert.rejects(identity.signInWithPassword({ email: "guest@example.test", password: "long-password" }), /security check/);
  await assert.rejects(identity.resetPasswordForEmail("guest@example.test"), /security check/);
  await identity.signUp({ email: " Guest@Example.test ", password: "long-password", captchaToken: "captcha", emailRedirectTo: "https://identity.example.test/" });
  assert.deepEqual(calls.at(-1), ["signUp", {
    email: "guest@example.test",
    password: "long-password",
    captchaToken: "captcha",
    emailRedirectTo: "https://identity.example.test/"
  }]);
  await identity.signInWithPassword({ email: "guest@example.test", password: "short", captchaToken: "captcha" });
  assert.deepEqual(calls.at(-1), ["signInWithPassword", {
    email: "guest@example.test", password: "short", captchaToken: "captcha"
  }]);
  await identity.resetPasswordForEmail(" Guest@Example.test ", { captchaToken: "captcha", redirectTo: "https://identity.example.test/" });
  assert.deepEqual(calls.at(-1), ["resetPasswordForEmail", "guest@example.test", {
    captchaToken: "captcha", redirectTo: "https://identity.example.test/"
  }]);
});

test("exposes normalized sessions, users and removable auth-state subscriptions", async () => {
  const { provider, calls, session, anonymousUser } = createProvider();
  const identity = createIdentityCapability({ provider });
  assert.deepEqual(await identity.getSession(), session);
  assert.deepEqual(await identity.refreshSession(), session);
  assert.deepEqual(await identity.getUser(), anonymousUser);
  const unsubscribe = identity.onAuthStateChange(() => {});
  assert.equal(typeof unsubscribe, "function");
  unsubscribe();
  assert.equal(calls.at(-1)[0], "unsubscribe");
});

test("password updates do not require CAPTCHA when Supabase does not accept it for updateUser", async () => {
  const { provider, calls } = createProvider();
  const identity = createIdentityCapability({ provider });
  await assert.rejects(identity.updatePassword("short"), /at least 8 characters/);
  await identity.updatePassword("long-password");
  assert.deepEqual(calls.at(-1), ["updatePassword", "long-password", undefined]);
});

test("guest email linking is opt-in and preserves the anonymous user id", async () => {
  const { provider, calls } = createProvider();
  const disabled = createIdentityCapability({ provider });
  await assert.rejects(disabled.linkAnonymousEmail({ email: "guest@example.test" }), /not enabled/);
  const identity = createIdentityCapability({ provider, accountUpgrade: true });
  const linked = await identity.linkAnonymousEmail({
    email: " Guest@Example.test ",
    emailRedirectTo: "https://identity.example.test/?mode=upgrade-password"
  });
  assert.equal(linked.id, "user-123");
  assert.equal(linked.pendingEmail, "guest@example.test");
  assert.deepEqual(calls.at(-1), ["linkAnonymousEmail", {
    email: "guest@example.test",
    emailRedirectTo: "https://identity.example.test/?mode=upgrade-password"
  }]);
});

test("refuses to link an email to an already registered user", async () => {
  const { provider } = createProvider({
    async getUser() { return { id: "registered", email: "person@example.test", isAnonymous: false }; }
  });
  const identity = createIdentityCapability({ provider, accountUpgrade: true });
  await assert.rejects(identity.linkAnonymousEmail({
    email: "person@example.test", captchaToken: "captcha"
  }), /Only a guest identity/);
});

test("propagates provider errors and delegates sign-out to the provider", async () => {
  const failure = new Error("identity provider unavailable");
  const { provider, calls } = createProvider({ async getSession() { throw failure; } });
  const identity = createIdentityCapability({ provider });
  await assert.rejects(identity.getSession(), error => error === failure);
  await identity.signOut();
  assert.deepEqual(calls.at(-1), ["signOut"]);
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
  assert.equal(new URL(identity.getAuthUrl({ mode: "upgrade-pending" })).searchParams.get("mode"), "upgrade-pending");
  assert.equal(new URL(identity.getLogoutUrl("https://idea-garden.quriospace.workers.dev/")).searchParams.get("action"), "logout");
  assert.throws(() => createIdentityClient({ identityHubUrl: "http://identity.example.test" }), /HTTPS/);
});

test("consumer Worker session handler forwards only the encrypted cookie through the configured Hub host", async () => {
  let forwarded;
  const handler = (await import("@creator-workspace/identity/worker")).createIdentitySessionHandler();
  const response = await handler(new Request("https://app.example.test/api/identity/session", {
    headers: { cookie: "other=ignore; cw_identity=opaque-encrypted-cookie" }
  }), {
    IDENTITY_HUB_HOST: "identity-hub.example.test",
    IDENTITY_HUB: {
      fetch: async request => {
        forwarded = request;
        return Response.json({ user: { id: "user-123" } });
      }
    }
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.id, "user-123");
  assert.equal(forwarded.url, "https://identity-hub.example.test/api/session");
  assert.equal(forwarded.headers.get("cookie"), "cw_identity=opaque-encrypted-cookie");
});

test("consumer Worker session handler does not contact the Hub without a cookie", async () => {
  const handler = (await import("@creator-workspace/identity/worker")).createIdentitySessionHandler();
  const response = await handler(new Request("https://app.example.test/api/identity/session"), {
    IDENTITY_HUB: { fetch: async () => { throw new Error("must not call the hub"); } }
  });
  assert.deepEqual(await response.json(), { user: null });
});

test("consumer Worker forwards the environment-specific Preview identity cookie name", async () => {
  let forwarded;
  const handler = (await import("@creator-workspace/identity/worker")).createIdentitySessionHandler();
  const response = await handler(new Request("https://app.example.test/api/identity/session", {
    headers: { cookie: "cw_identity=production-cookie; cw_identity_preview=preview-cookie" }
  }), {
    IDENTITY_COOKIE_NAME: "cw_identity_preview",
    IDENTITY_HUB_HOST: "identity-hub-preview.example.test",
    IDENTITY_HUB: {
      fetch: async request => {
        forwarded = request;
        return Response.json({ user: null });
      }
    }
  });
  assert.equal(response.status, 200);
  assert.equal(forwarded.headers.get("cookie"), "cw_identity_preview=preview-cookie");
});
