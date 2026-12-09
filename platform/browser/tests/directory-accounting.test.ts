import assert from "node:assert/strict";
import test from "node:test";
import { reconcileActiveSessions } from "../directory-accounting.js";
test("removes only sessions confirmed inactive", async () => {
  const result = await reconcileActiveSessions(["active", "expired", "unknown"], async id =>
    id === "active" ? "active" : id === "expired" ? "inactive" : "unknown");
  assert.deepEqual(result, ["active", "unknown"]);
});
test("retains a session when its provider status probe throws", async () => {
  const result = await reconcileActiveSessions(["uncertain"], async () => { throw new Error("provider unavailable"); });
  assert.deepEqual(result, ["uncertain"]);
});
