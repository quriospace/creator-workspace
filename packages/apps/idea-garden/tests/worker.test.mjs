import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker/index.mjs";

test("worker health response reports loaded capabilities", async () => {
  const response = await worker.fetch(new Request("https://example.test/health"), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    application: "idea-garden",
    status: "ok",
    sourceCommit: null,
    capabilities: ["idea-tags"]
  });
});

test("worker routes capability service calls through the runtime", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/ideas/tags", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Build a community garden", note: "Shared planting tools" })
  }), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { tags: ["community", "garden", "planting", "shared"] });
});
