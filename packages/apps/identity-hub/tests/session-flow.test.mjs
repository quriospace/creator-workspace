import assert from "node:assert/strict";
import test from "node:test";
import { createIdentitySessionFlow } from "../site/session-flow.js";

function setup() {
  const calls = [];
  const flow = createIdentitySessionFlow({
    publishSession: async session => calls.push(["publish", session.access_token]),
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
  access_token: "access-token",
  user: { id: "confirmed-user", is_anonymous: false }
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
    publishSession: async session => calls.push(["publish", session.access_token]),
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
