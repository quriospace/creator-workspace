import assert from "node:assert/strict";
import test from "node:test";
import { createIdentitySessionFlow } from "../site/session-flow.js";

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

test("TOKEN_REFRESHED publishes the SDK-managed access token without a second refresh", async () => {
  const { calls, flow } = setup();
  const renewed = { ...session, accessToken: "new-access-token" };
  await flow.handleAuthStateChange("TOKEN_REFRESHED", renewed);
  assert.deepEqual(calls, [
    ["publish", "new-access-token"],
    ["render", "confirmed-user"]
  ]);
});

test("INITIAL_SESSION completes authentication and returns to the requesting app when a return is expected", async () => {
  const { calls, flow } = setup();
  await flow.handleAuthStateChange("INITIAL_SESSION", session);
  assert.deepEqual(calls, [
    ["publish", "access-token"],
    ["render", "confirmed-user"],
    ["complete"],
    ["return"]
  ]);
});

test("INITIAL_SESSION does not leave account-management screens", async () => {
  const calls = [];
  const flow = createIdentitySessionFlow({
    publishSession: async session => calls.push(["publish", session.accessToken]),
    clearSharedSession: async () => {},
    renderUser: user => calls.push(["render", user?.id || null]),
    returnToApplication: async () => calls.push(["return"]),
    returnAfterAuthentication: false,
    onComplete: () => calls.push(["complete"])
  });
  await flow.handleAuthStateChange("INITIAL_SESSION", session);
  assert.deepEqual(calls, [
    ["publish", "access-token"],
    ["render", "confirmed-user"]
  ]);
});

test("logout with an existing session and valid returnTo ignores INITIAL_SESSION auto-return and completes sign-out first", async () => {
  const calls = [];
  const flow = createIdentitySessionFlow({
    publishSession: async current => calls.push(["publish", current.accessToken]),
    clearSharedSession: async () => calls.push(["clear"]),
    renderUser: user => calls.push(["render", user?.id || null]),
    returnToApplication: async () => calls.push(["return"]),
    returnAfterAuthentication: false,
    onComplete: () => calls.push(["complete"])
  });

  // action=logout disables the INITIAL_SESSION authentication-return path,
  // even when an existing session and a validated returnTo are present.
  await flow.handleAuthStateChange("INITIAL_SESSION", session);
  assert.deepEqual(calls, [
    ["publish", "access-token"],
    ["render", "confirmed-user"]
  ]);

  await flow.completeLogout(
    async () => calls.push(["signOut"]),
    () => calls.push(["message", "signed out"])
  );
  assert.deepEqual(calls, [
    ["publish", "access-token"],
    ["render", "confirmed-user"],
    ["signOut"],
    ["clear"],
    ["message", "signed out"],
    ["return"]
  ]);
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

test("initialization, SDK token renewal and sign-out keep the shared session in sync", async () => {
  const { calls, flow } = setup();
  await flow.handleAuthStateChange("INITIAL_SESSION", session);
  await flow.handleAuthStateChange("TOKEN_REFRESHED", { ...session, accessToken: "renewed-access-token" });
  await flow.handleAuthStateChange("SIGNED_OUT", null);
  assert.deepEqual(calls, [
    ["publish", "access-token"],
    ["render", "confirmed-user"],
    ["complete"],
    ["return"],
    ["publish", "renewed-access-token"],
    ["render", "confirmed-user"],
    ["clear"],
    ["render", null]
  ]);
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
