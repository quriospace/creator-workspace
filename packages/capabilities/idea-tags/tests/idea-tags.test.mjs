import assert from "node:assert/strict";
import test from "node:test";
import { createCapability } from "@creator-workspace/capability-idea-tags";

test("idea tags capability returns deterministic relevant tags", async () => {
  const capability = await createCapability();
  const tags = await capability.services["ideas.suggestTags"]({
    title: "Build a community garden",
    note: "A garden for the local community with shared planting tools"
  });
  assert.deepEqual(tags, ["community", "garden", "planting", "shared"]);
});
