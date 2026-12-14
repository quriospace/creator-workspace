import assert from "node:assert/strict";
import test from "node:test";
import {
  AIInferenceError,
  capability,
  createAIInferenceService,
  createNativeWorkersAIProvider,
  type GenerationRequest
} from "../capabilities/ai-inference/server/index.js";

type Env = {
  AI_ENABLED?: string;
  AI_MODEL?: string;
  AI?: {
    run(model: string, input: {
      messages: GenerationRequest["messages"];
      max_tokens: number;
      temperature: number;
    }): Promise<unknown>;
  };
};

function context(env: Env) {
  return { env, capabilities: {}, buildType: "preview" as const, projects: [] };
}

test("capability exposes an internal service and no public routes", () => {
  assert.equal(capability.id, "ai-inference");
  assert.equal(capability.routes, undefined);
  assert.equal(typeof capability.createServices, "function");
});

test("Native Workers AI receives canonical role-based messages and trusted model configuration", async () => {
  const calls: Array<{ model: string; input: unknown }> = [];
  const env: Env = {
    AI_ENABLED: "true",
    AI_MODEL: "@cf/example/trusted-model",
    AI: {
      async run(model, input) {
        calls.push({ model, input });
        return {
          response: "A normalized answer.",
          finish_reason: "stop",
          usage: { input_tokens: 12, output_tokens: 8 }
        };
      }
    }
  };
  const service = createAIInferenceService(context(env));
  const result = await service.generate({
    messages: [
      { role: "system", content: "Trusted instruction." },
      { role: "user", content: "A learner question." }
    ],
    options: { temperature: 0.4, maxOutputTokens: 300 }
  });

  assert.deepEqual(result, {
    text: "A normalized answer.",
    finishReason: "stop",
    usage: { inputTokens: 12, outputTokens: 8 }
  });
  assert.equal(calls[0].model, "@cf/example/trusted-model");
  assert.deepEqual(calls[0].input, {
    messages: [
      { role: "system", content: "Trusted instruction." },
      { role: "user", content: "A learner question." }
    ],
    max_tokens: 300,
    temperature: 0.4
  });
});

test("uses bounded defaults and the default model when trusted values are absent", async () => {
  let call: { model: string; input: unknown } | undefined;
  const provider = createNativeWorkersAIProvider({
    AI: {
      async run(model, input) {
        call = { model, input };
        return { response: "ok" };
      }
    }
  });
  await provider.generate({ messages: [{ role: "user", content: "Hello" }] });
  assert.equal(call?.model, "@cf/meta/llama-3.1-8b-instruct-fast");
  assert.deepEqual(call?.input, {
    messages: [{ role: "user", content: "Hello" }],
    max_tokens: 768,
    temperature: 0.2
  });
});

test("status reports availability without invoking inference", () => {
  const enabled = createAIInferenceService(context({
    AI_ENABLED: "true",
    AI: { async run() { return { response: "unused" }; } }
  }));
  const disabled = createAIInferenceService(context({ AI_ENABLED: "false" }));
  const unconfigured = createAIInferenceService(context({ AI_ENABLED: "true" }));
  assert.deepEqual(enabled.status(), { available: true });
  assert.deepEqual(disabled.status(), { available: false });
  assert.deepEqual(unconfigured.status(), { available: false });
});

test("disabled inference never invokes the provider", async () => {
  let invoked = false;
  const service = createAIInferenceService(context({ AI_ENABLED: "false" }), {
    async generate() { invoked = true; return { text: "unexpected" }; }
  });
  await assert.rejects(
    () => service.generate({ messages: [{ role: "user", content: "Hello" }] }),
    (error: unknown) => error instanceof AIInferenceError && error.category === "disabled"
  );
  assert.equal(invoked, false);
});

test("normalizes provider failures without leaking provider details", async () => {
  const provider = createNativeWorkersAIProvider({
    AI_ENABLED: "true",
    AI: { async run() { throw new Error("provider secret detail"); } }
  });
  await assert.rejects(
    () => provider.generate({ messages: [{ role: "user", content: "Hello" }] }),
    (error: unknown) => error instanceof AIInferenceError &&
      error.category === "provider_unavailable" &&
      error.retryable &&
      !error.message.includes("provider secret detail")
  );
});

test("rejects malformed provider responses", async () => {
  const provider = createNativeWorkersAIProvider({
    AI: { async run() { return { response: 42 }; } }
  });
  await assert.rejects(
    () => provider.generate({ messages: [{ role: "user", content: "Hello" }] }),
    (error: unknown) => error instanceof AIInferenceError && error.category === "provider_error" && error.retryable === false
  );
});

test("validates message roles, non-empty content, aggregate size and options before provider invocation", async () => {
  let invoked = false;
  const service = createAIInferenceService(context({ AI_ENABLED: "true" }), {
    async generate() { invoked = true; return { text: "unused" }; }
  });
  const invalid: GenerationRequest[] = [
    { messages: [] },
    { messages: [{ role: "developer" as never, content: "Unsupported role" }] },
    { messages: [{ role: "user", content: "  " }] },
    { messages: [{ role: "user", content: "x".repeat(12_001) }] },
    { messages: [{ role: "user", content: "Hello" }], options: { temperature: 2.1 } },
    { messages: [{ role: "user", content: "Hello" }], options: { maxOutputTokens: 1025 } }
  ];

  for (const request of invalid) {
    await assert.rejects(
      () => service.generate(request),
      (error: unknown) => error instanceof AIInferenceError && error.category === "invalid_request"
    );
  }
  assert.equal(invoked, false);
});

test("rejects excessive message count", async () => {
  const service = createAIInferenceService(context({ AI_ENABLED: "true" }), {
    async generate() { return { text: "unused" }; }
  });
  await assert.rejects(
    () => service.generate({
      messages: Array.from({ length: 41 }, () => ({ role: "user" as const, content: "Hello" }))
    }),
    (error: unknown) => error instanceof AIInferenceError && error.category === "invalid_request"
  );
});

test("normalizes unknown finish reasons and omits unavailable usage metadata", async () => {
  const provider = createNativeWorkersAIProvider({
    AI: { async run() { return { response: "ok", finish_reason: "unexpected-provider-value" }; } }
  });
  assert.deepEqual(await provider.generate({ messages: [{ role: "user", content: "Hello" }] }), {
    text: "ok",
    finishReason: "other"
  });
});
