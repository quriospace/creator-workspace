import assert from "node:assert/strict";
import test from "node:test";
import { createWorker } from "../worker/index.mjs";

test("concurrent requests share one capability runtime initialization", async () => {
  let initializationCount = 0;
  let releaseInitialization;
  const barrier = new Promise(resolve => { releaseInitialization = resolve; });
  const app = createWorker({
    capabilitiesFactory: async () => {
      initializationCount += 1;
      await barrier;
      return { capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }, { id: "ai" }], invoke: async () => undefined };
    }
  });

  const first = app.fetch(new Request("https://example.test/health"), {});
  const second = app.fetch(new Request("https://example.test/health"), {});
  assert.equal(initializationCount, 1);
  releaseInitialization();
  const responses = await Promise.all([first, second]);
  assert.deepEqual(responses.map(response => response.status), [200, 200]);
});

test("failed runtime initialization is not cached permanently", async () => {
  let initializationCount = 0;
  const app = createWorker({
    capabilitiesFactory: async () => {
      initializationCount += 1;
      if (initializationCount === 1) throw new Error("transient initialization failure");
      return { capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }, { id: "ai" }], invoke: async () => undefined };
    }
  });

  await assert.rejects(app.fetch(new Request("https://example.test/health"), {}), /transient initialization failure/);
  const response = await app.fetch(new Request("https://example.test/health"), {});
  assert.equal(response.status, 200);
  assert.equal(initializationCount, 2);
});
