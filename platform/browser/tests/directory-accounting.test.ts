import assert from "node:assert/strict";
import test from "node:test";

import { reconcileActiveSessions } from "../directory-accounting.js";

test("directory accounting prunes only explicitly inactive sessions", async () => {
  const probes: Record<string, "active" | "inactive" | "unknown" | "throw"> = {
    active: "active",
    expired: "inactive",
    throttled: "unknown",
    unavailable: "throw",
  };

  const result = await reconcileActiveSessions(
    Object.keys(probes),
    async (id) => {
      const outcome = probes[id];
      if (outcome === "throw") throw new Error("temporary provider failure");
      return outcome;
    },
  );

  assert.deepEqual(result, ["active", "throttled", "unavailable"]);
});

test("an unknown provider response retains a registration and still counts toward capacity", async () => {
  const existing = ["session-a", "session-b", "session-c"];
  const reconciled = await reconcileActiveSessions(existing, async (id) =>
    id === "session-b" ? "inactive" : id === "session-c" ? "unknown" : "active",
  );

  assert.deepEqual(reconciled, ["session-a", "session-c"]);
  assert.equal(reconciled.length, 2);
});
