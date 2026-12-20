import assert from "node:assert/strict";
import test from "node:test";
import { CloudflareAIProviderError, createRuntimeServices } from "../src/index.mjs";

function createProvider({ binding, model, enabled = false } = {}) {
  const services = createRuntimeServices({
    config: { bindingEnv: "AI", enabledEnv: "AI_ENABLED", modelEnv: "AI_MODEL" },
    env: { AI: binding, AI_ENABLED: enabled ? "true" : "false", AI_MODEL: model }
  });
  return {
    status() { return services["ai.provider.status"](); },
    generate(request) { return services["ai.provider.generate"](request); }
  };
}

test("uses the trusted model and canonical role-based message input", async () => {
  let call;
  const provider = createProvider({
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

test("normalizes common provider text response shapes", async () => {
  const responses = [
    ["A plain response.", "A plain response."],
    [{ response: "Native Workers AI response." }, "Native Workers AI response."],
    [{ output_text: "Unified output text." }, "Unified output text."],
    [{ choices: [{ message: { content: "Chat completion content." }, finish_reason: "stop" }] }, "Chat completion content."],
    [{ content: [{ type: "text", text: "Part one. " }, { type: "text", text: "Part two." }] }, "Part one. Part two."]
  ];
  for (const [response, expected] of responses) {
    const provider = createProvider({ enabled: true, binding: { async run() { return response; } } });
    assert.equal((await provider.generate({ messages: [{ role: "user", content: "Hello" }] })).text, expected);
  }
});

test("reports unavailable when disabled or when the binding is missing", () => {
  assert.deepEqual(createProvider({ enabled: false, binding: { run() {} } }).status(), { available: false });
  assert.deepEqual(createProvider({ enabled: true }).status(), { available: false });
});

test("disabled provider never invokes inference", async () => {
  let invoked = false;
  const provider = createProvider({ enabled: false, binding: { async run() { invoked = true; return { response: "unexpected" }; } } });
  await assert.rejects(
    () => provider.generate({ messages: [{ role: "user", content: "Hello" }] }),
    error => error instanceof CloudflareAIProviderError && error.category === "disabled"
  );
  assert.equal(invoked, false);
});

test("normalizes provider failures without exposing provider details", async () => {
  const provider = createProvider({ enabled: true, binding: { async run() { throw new Error("account-specific secret"); } } });
  await assert.rejects(
    () => provider.generate({ messages: [{ role: "user", content: "Hello" }] }),
    error => error instanceof CloudflareAIProviderError && error.category === "provider_unavailable" &&
      error.retryable && !error.message.includes("account-specific secret")
  );
});

test("rejects malformed responses with content-free diagnostics", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    for (const response of [{ response: 42, privateField: "must not be logged" }, { choices: [] }]) {
      const provider = createProvider({ enabled: true, binding: { async run() { return response; } } });
      await assert.rejects(
        () => provider.generate({ messages: [{ role: "user", content: "Hello" }] }),
        error => error instanceof CloudflareAIProviderError && error.category === "provider_error"
      );
    }
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(warnings.length, 2);
  assert.deepEqual(warnings[0][1].responseKeys, ["response", "privateField"]);
  assert.equal(warnings[0][1].textType, "undefined");
  assert.equal(JSON.stringify(warnings).includes("must not be logged"), false);
});

test("does not impose a provider-specific character limit", async () => {
  const expected = "x".repeat(12000);
  const provider = createProvider({ enabled: true, binding: { async run() { return { response: expected }; } } });
  assert.equal((await provider.generate({ messages: [{ role: "user", content: "Hello" }] })).text.length, 12000);
});

test("runtime factory maps declared Worker bindings into AI capability host services", async () => {
  const services = createRuntimeServices({
    config: { bindingEnv: "AI", enabledEnv: "AI_ENABLED", modelEnv: "AI_MODEL" },
    env: { AI: { async run(model) { return { response: model }; } }, AI_ENABLED: "true", AI_MODEL: "@cf/example/model" }
  });
  assert.deepEqual(services["ai.provider.status"](), { available: true });
  assert.equal((await services["ai.provider.generate"]({ messages: [{ role: "user", content: "hello" }] })).text, "@cf/example/model");
  assert.throws(() => createRuntimeServices({ config: { bindingEnv: "bad-name", enabledEnv: "AI_ENABLED" }, env: {} }), /bindingEnv/);
});
