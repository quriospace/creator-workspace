import assert from "node:assert/strict";
import test from "node:test";
import { createIdentitySessionFlow, ensurePublishableSession } from "../site/session-flow.js";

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
  accessToken: "access-token-long-enough-for-contract",
  refreshToken: "refresh-token-long-enough-for-contract",
  user: { id: "confirmed-user", isAnonymous: false }
};

test("asynchronous SIGNED_IN callback publishes the session and returns to the requesting app", async () => {
  const { calls, flow } = setup();
  await flow.handleAuthStateChange("SIGNED_IN", session);
  assert.deepEqual(calls, [["publish", session.accessToken], ["render", "confirmed-user"], ["complete"], ["return"]]);
});

test("parallel initial-session and SIGNED_IN completion share one publication and redirect", async () => {
  const { calls, flow } = setup();
  await Promise.all([flow.completeAuthentication(session), flow.handleAuthStateChange("SIGNED_IN", session)]);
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
  assert.deepEqual(calls, [["publish", session.accessToken], ["render", "confirmed-user"], ["complete"]]);
});

test("uses the canonical persisted pair when an auth callback omits its refresh token", async () => {
  const original = { accessToken: "callback-access-token-long-enough", user: { id: "same-user" } };
  const persisted = { accessToken: "persisted-access-token-long-enough", refreshToken: "persisted-refresh-token-long-enough", user: { id: "same-user" } };
  const calls = [];
  const result = await ensurePublishableSession(original, {
    getSession: async () => { calls.push("getSession"); return persisted; },
    refreshSession: async () => { calls.push("refreshSession"); throw new Error("must not refresh during publication"); }
  });
  assert.equal(result, persisted);
  assert.deepEqual(calls, ["getSession"]);
});

test("does not initiate a refresh when callback and persisted sessions both lack a refresh token", async () => {
  const calls = [];
  await assert.rejects(
    ensurePublishableSession({ accessToken: "callback-access-token-long-enough", user: { id: "same-user" } }, {
      getSession: async () => {
        calls.push("getSession");
        return { accessToken: "persisted-access-token-long-enough", user: { id: "same-user" } };
      },
      refreshSession: async () => { calls.push("refreshSession"); return null; }
    }),
    /no additional refresh was attempted/i
  );
  assert.deepEqual(calls, ["getSession"]);
});

test("does not publish a persisted session belonging to a different user", async () => {
  await assert.rejects(
    ensurePublishableSession({ accessToken: "callback-access-token-long-enough", user: { id: "original-user" } }, {
      getSession: async () => ({
        accessToken: "persisted-access-token-long-enough",
        refreshToken: "persisted-refresh-token-long-enough",
        user: { id: "other-user" }
      }),
      refreshSession: async () => { throw new Error("must not refresh during publication"); }
    }),
    /identity session changed/
  );
});

test("accepts valid provider token pairs larger than the former arbitrary limits", async () => {
  const largeSession = { accessToken: "a".repeat(3000), refreshToken: "r".repeat(5000), user: { id: "same-user" } };
  const result = await ensurePublishableSession(largeSession, {
    getSession: async () => { throw new Error("valid callback should not need recovery"); },
    refreshSession: async () => { throw new Error("valid callback should not need refresh"); }
  });
  assert.equal(result, largeSession);
});
