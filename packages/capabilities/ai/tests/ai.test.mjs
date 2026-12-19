import assert from "node:assert/strict";
import test from "node:test";
import { AICapabilityError, createCapability } from "../src/index.mjs";

function services({ available = true, generate = async () => ({ text: "A suggestion." }) } = {}) {
  return { "ai.provider.status": async () => ({ available }), "ai.provider.generate": generate };
}

test("exposes only the provider-neutral status and generation services", async () => {
  const capability = await createCapability({ services: services() });
  assert.equal(capability.id, "ai");
  assert.deepEqual(Object.keys(capability.services).sort(), ["ai.generate", "ai.status"]);
  assert.deepEqual(await capability.services["ai.status"](), { available: true });
});

test("delegates validated role-based generation and normalizes the result", async () => {
  let received;
  const capability = await createCapability({
    services: services({ generate: async request => {
      received = request;
      return { text: "  A clear suggestion.  ", finishReason: "stop", usage: { inputTokens: 5 } };
    } })
  });
  const request = {
    messages: [{ role: "system", content: "Trusted instructions." }, { role: "user", content: "Idea content." }],
    options: { temperature: 0.3, maxOutputTokens: 256 }
  };
  assert.deepEqual(await capability.services["ai.generate"](request), {
    text: "A clear suggestion.", finishReason: "stop", usage: { inputTokens: 5 }
  });
  assert.equal(received, request);
});

test("disabled AI never invokes the provider", async () => {
  let invoked = false;
  const capability = await createCapability({
    services: services({ available: false, generate: async () => { invoked = true; return { text: "unexpected" }; } })
  });
  await assert.rejects(
    () => capability.services["ai.generate"]({ messages: [{ role: "user", content: "Hello" }] }),
    error => error instanceof AICapabilityError && error.category === "disabled"
  );
  assert.equal(invoked, false);
});

test("rejects malformed roles, empty messages, excessive input and invalid options before inference", async () => {
  let invoked = false;
  const capability = await createCapability({ services: services({ generate: async () => { invoked = true; return { text: "unused" }; } }) });
  const invalid = [
    { messages: [] },
    { messages: [{ role: "developer", content: "Unsupported" }] },
    { messages: [{ role: "user", content: " " }] },
    { messages: [{ role: "user", content: "x".repeat(12001) }] },
    { messages: [{ role: "user", content: "Hello" }], options: { temperature: 2.1 } },
    { messages: [{ role: "user", content: "Hello" }], options: { maxOutputTokens: 769 } }
  ];
  for (const request of invalid) {
    await assert.rejects(
      () => capability.services["ai.generate"](request),
      error => error instanceof AICapabilityError && error.category === "invalid_request"
    );
  }
  assert.equal(invoked, false);
});

test("requires provider host services and rejects output beyond the request-derived safety bound", async () => {
  await assert.rejects(() => createCapability({ services: {} }), /requires ai\.provider\.generate and ai\.provider\.status/);
  const capability = await createCapability({ services: services({ generate: async () => ({ text: "x".repeat(24577) }) }) });
  await assert.rejects(
    () => capability.services["ai.generate"]({ messages: [{ role: "user", content: "Hello" }], options: { maxOutputTokens: 768 } }),
    error => error instanceof AICapabilityError && error.category === "provider_error"
  );
});

test("accepts responses larger than the former fixed limit when permitted by the token budget", async () => {
  const capability = await createCapability({ services: services({ generate: async () => ({ text: "x".repeat(12000) }) }) });
  const result = await capability.services["ai.generate"]({
    messages: [{ role: "user", content: "Hello" }],
    options: { maxOutputTokens: 768 }
  });
  assert.equal(result.text.length, 12000);
});

test("applies the output bound to the requested token budget", async () => {
  const capability = await createCapability({ services: services({ generate: async () => ({ text: "x".repeat(3201) }) }) });
  await assert.rejects(
    () => capability.services["ai.generate"]({
      messages: [{ role: "user", content: "Hello" }],
      options: { maxOutputTokens: 100 }
    }),
    error => error instanceof AICapabilityError && error.category === "provider_error"
  );
});
