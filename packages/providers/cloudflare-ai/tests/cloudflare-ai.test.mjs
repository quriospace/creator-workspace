import assert from "node:assert/strict";
import test from "node:test";
import { CloudflareAIProviderError, createCloudflareAIProvider } from "../src/index.mjs";

test("uses the trusted model and canonical role-based message input", async () => {
  let call;
  const provider = createCloudflareAIProvider({
    enabled: true, model: "@cf/example/model",
    binding: { async run(model, input) {
      call = { model, input };
      return { response: "A useful suggestion.", finish_reason: "stop", usage: { input_tokens: 18, output_tokens: 9 } };
    } }
  });
  const result = await provider.generate({
    messages: [{ role: "system", content: "Trusted instruction." }, { role: "user", content: "Untrusted idea data." }],
    options: { temperature: 0.4, maxOutputTokens: 300 }
  });
  assert.equal(call.model, "@cf/example/model");
  assert.deepEqual(call.input, {
    messages: [{ role: "system", content: "Trusted instruction." }, { role: "user", content: "Untrusted idea data." }],
    max_tokens: 300, temperature: 0.4
  });
  assert.deepEqual(result, { text: "A useful suggestion.", finishReason: "stop", usage: { inputTokens: 18, outputTokens: 9 } });
});

test("reports unavailable when disabled or when the binding is missing", () => {
  assert.deepEqual(createCloudflareAIProvider({ enabled: false, binding: { run() {} } }).status(), { available: false });
  assert.deepEqual(createCloudflareAIProvider({ enabled: true }).status(), { available: false });
});

test("disabled provider never invokes inference", async () => {
  let invoked = false;
  const provider = createCloudflareAIProvider({ enabled: false, binding: { async run() { invoked = true; return { response: "unexpected" }; } } });
  await assert.rejects(
    () => provider.generate({ messages: [{ role: "user", content: "Hello" }] }),
    error => error instanceof CloudflareAIProviderError && error.category === "disabled"
  );
  assert.equal(invoked, false);
});

test("normalizes provider failures without exposing provider details", async () => {
  const provider = createCloudflareAIProvider({ enabled: true, binding: { async run() { throw new Error("account-specific secret"); } } });
  await assert.rejects(
    () => provider.generate({ messages: [{ role: "user", content: "Hello" }] }),
    error => error instanceof CloudflareAIProviderError && error.category === "provider_unavailable" &&
      error.retryable && !error.message.includes("account-specific secret")
  );
});

test("rejects malformed and oversized model responses with content-free diagnostics", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    for (const response of [
      { response: 42, privateField: "must not be logged" },
      { response: "x".repeat(8001) }
    ]) {
      const provider = createCloudflareAIProvider({ enabled: true, binding: { async run() { return response; } } });
      await assert.rejects(
        () => provider.generate({ messages: [{ role: "user", content: "Hello" }] }),
        error => error instanceof CloudflareAIProviderError && error.category === "provider_error"
      );
    }
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(warnings.length, 2);
  assert.equal(warnings[0][0], "Cloudflare Workers AI returned an unusable response");
  assert.deepEqual(warnings[0][1].responseKeys, ["response", "privateField"]);
  assert.equal(warnings[0][1].textType, "number");
  assert.equal(warnings[1][1].textLength, 8001);
  assert.equal(JSON.stringify(warnings).includes("must not be logged"), false);
  assert.equal(JSON.stringify(warnings).includes("x".repeat(80)), false);
});

test("supports string responses and normalizes unknown finish reasons", async () => {
  const provider = createCloudflareAIProvider({ enabled: true, binding: { async run() { return "A plain response."; } } });
  assert.deepEqual(await provider.generate({ messages: [{ role: "user", content: "Hello" }] }), { text: "A plain response." });
});
