import assert from "node:assert/strict";
import test from "node:test";
import { createIdentitySessionFlow, ensureRefreshableSession } from "../site/session-flow.js";

function setup() {
  const calls = [];
  const flow = createIdentitySessionFlow({
    publishSession: async session => calls.push(["publish", session.accessToken]),
    clearSharedSession: async () => calls.push(["clear"]),
    renderUser: user => calls.push(["render", user?.id || null]),
    returnToApplication: async () => calls.push(["return"]),
    showRecovery: () => calls.push(["recovery"]),
    onComplete: () => calls.push(["complete"]),
    onError: error => calls.push(["error", error.message])
  });
  return { calls, flow };
}

const session = {
  accessToken: "access-token",
  user: { id: "confirmed-user", isAnonymous: false }
};

test("asynchronous SIGNED_IN callback publishes the session and returns to the requesting app", async () => {
  const { calls, flow } = setup();
  await flow.handleAuthStateChange("SIGNED_IN", session);
  assert.deepEqual(calls, [
    ["publish", "access-token"],
    ["render", "confirmed-user"],
    ["complete"],
    ["return"]
  ]);
});

test("parallel initial-session and SIGNED_IN completion share one publication and redirect", async () => {
  const { calls, flow } = setup();
  await Promise.all([
    flow.completeAuthentication(session),
    flow.handleAuthStateChange("SIGNED_IN", session)
  ]);
  assert.equal(calls.filter(([name]) => name === "publish").length, 1);
  assert.equal(calls.filter(([name]) => name === "return").length, 1);
});

test("signed-out auth events clear the shared session without redirecting", async () => {
  const { calls, flow } = setup();
  await flow.handleAuthStateChange("SIGNED_OUT", null);
  assert.deepEqual(calls, [["clear"], ["render", null]]);
});

test("password recovery events retain the recovery screen", async () => {
  const { calls, flow } = setup();
  await flow.handleAuthStateChange("PASSWORD_RECOVERY", null);
  assert.deepEqual(calls, [["clear"], ["render", null], ["recovery"]]);
});

test("publication failures are surfaced instead of silently stalling the auth flow", async () => {
  const calls = [];
  const flow = createIdentitySessionFlow({
    publishSession: async () => { throw new Error("cookie publish failed"); },
    clearSharedSession: async () => {},
    renderUser: () => {},
    returnToApplication: async () => calls.push("return"),
    onError: error => calls.push(error.message)
  });
  await flow.handleAuthStateChange("SIGNED_IN", session);
  assert.deepEqual(calls, ["cookie publish failed"]);
});

test("account-management flows publish signed-in sessions without returning to the app", async () => {
  const calls = [];
  const flow = createIdentitySessionFlow({
    publishSession: async session => calls.push(["publish", session.accessToken]),
    clearSharedSession: async () => {},
    renderUser: user => calls.push(["render", user?.id || null]),
    returnToApplication: async () => calls.push(["return"]),
    returnAfterAuthentication: false,
    onComplete: () => calls.push(["complete"])
  });
  await flow.handleAuthStateChange("SIGNED_IN", session);
  assert.deepEqual(calls, [
    ["publish", "access-token"],
    ["render", "confirmed-user"],
    ["complete"]
  ]);
});


test("uses the latest persisted provider session when an auth callback omits its refresh token", async () => {
  const original = { accessToken: "callback-access-token", user: { id: "same-user" } };
  const persisted = { accessToken: "persisted-access-token", refreshToken: "persisted-refresh-token", user: { id: "same-user" } };
  const calls = [];
  const result = await ensureRefreshableSession(original, {
    getSession: async () => { calls.push("getSession"); return persisted; },
    refreshSession: async () => { calls.push("refreshSession"); throw new Error("should not refresh"); }
  });
  assert.equal(result, persisted);
  assert.deepEqual(calls, ["getSession"]);
});

test("refreshes the provider session when persisted state also lacks a refresh token", async () => {
  const refreshed = { accessToken: "new-access-token-long-enough", refreshToken: "new-refresh-token-long-enough", user: { id: "same-user" } };
  const calls = [];
  const result = await ensureRefreshableSession({ accessToken: "old-access-token", user: { id: "same-user" } }, {
    getSession: async () => { calls.push("getSession"); return { accessToken: "old-access-token", user: { id: "same-user" } }; },
    refreshSession: async () => { calls.push("refreshSession"); return refreshed; }
  });
  assert.equal(result, refreshed);
  assert.deepEqual(calls, ["getSession", "refreshSession"]);
});

test("does not publish a refreshed session belonging to a different user", async () => {
  await assert.rejects(
    ensureRefreshableSession({ accessToken: "old-access-token", user: { id: "original-user" } }, {
      getSession: async () => ({ accessToken: "new-access-token-long-enough", refreshToken: "new-refresh-token-long-enough", user: { id: "other-user" } }),
      refreshSession: async () => { throw new Error("should not refresh"); }
    }),
    /identity session changed/
  );
});

test("reports only token lengths when neither persisted nor refreshed session is usable", async () => {
  await assert.rejects(
    ensureRefreshableSession({ accessToken: "callback-access-token-long-enough", user: { id: "same-user" } }, {
      getSession: async () => ({ accessToken: "persisted-access-token-long-enough", user: { id: "same-user" } }),
      refreshSession: async () => null
    }),
    error => {
      assert.match(error.message, /callback: access=33, refresh=missing/);
      assert.match(error.message, /persisted: access=34, refresh=missing/);
      assert.match(error.message, /refreshed: access=missing, refresh=missing/);
      assert.equal(error.message.includes("callback-access-token-long-enough"), false);
      assert.equal(error.message.includes("persisted-access-token-long-enough"), false);
      return true;
    }
  );
});


test("replaces a present but invalid short refresh token before publishing", async () => {
  const original = { accessToken: "callback-access-token-long-enough", refreshToken: "short", user: { id: "same-user" } };
  const persisted = { accessToken: "persisted-access-token-long-enough", refreshToken: "persisted-refresh-token-long-enough", user: { id: "same-user" } };
  const calls = [];
  const result = await ensureRefreshableSession(original, {
    getSession: async () => { calls.push("getSession"); return persisted; },
    refreshSession: async () => { calls.push("refreshSession"); throw new Error("should not refresh"); }
  });
  assert.equal(result, persisted);
  assert.deepEqual(calls, ["getSession"]);
});

test("refreshes persisted tokens when either token is outside the Worker contract", async () => {
  const refreshed = { accessToken: "refreshed-access-token-long-enough", refreshToken: "refreshed-refresh-token-long-enough", user: { id: "same-user" } };
  const calls = [];
  const result = await ensureRefreshableSession({ accessToken: "callback-access-token-long-enough", refreshToken: "short", user: { id: "same-user" } }, {
    getSession: async () => { calls.push("getSession"); return { accessToken: "persisted-access-token-long-enough", refreshToken: "short", user: { id: "same-user" } }; },
    refreshSession: async () => { calls.push("refreshSession"); return refreshed; }
  });
  assert.equal(result, refreshed);
  assert.deepEqual(calls, ["getSession", "refreshSession"]);
});


test("accepts valid provider token pairs larger than the previous arbitrary limits", async () => {
  const largeSession = {
    accessToken: "a".repeat(3000),
    refreshToken: "r".repeat(5000),
    user: { id: "same-user" }
  };
  const result = await ensureRefreshableSession(largeSession, {
    getSession: async () => { throw new Error("a valid callback session should not need recovery"); },
    refreshSession: async () => { throw new Error("a valid callback session should not need refresh"); }
  });
  assert.equal(result, largeSession);
});
