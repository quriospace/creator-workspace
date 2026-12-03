import assert from "node:assert/strict";
import test from "node:test";
import { handleRequest } from "../src/worker.js";

function makeEnv(overrides = {}) {
  const calls = [];
  return {
    calls,
    AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast",
    AI_ENABLED: "true",
    AI: {
      async run(model, input) {
        calls.push({ model, input });
        return { response: "Here is a clear explanation." };
      }
    },
    AI_RATE_LIMITER: {
      async limit(options) {
        calls.push({ rateLimit: options });
        return { success: true };
      }
    },
    ASSETS: {
      async fetch(request) {
        return new Response("static asset: " + new URL(request.url).pathname);
      }
    },
    ...overrides
  };
}

function post(body, headers = {}) {
  return new Request("https://workspace.example/api/ai", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.10", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body)
  });
}

test("status reports availability without invoking inference", async () => {
  const env = makeEnv();
  const response = await handleRequest(new Request("https://workspace.example/api/ai/status"), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    available: true,
    tasks: ["explain", "summarize", "practice", "tutor"]
  });
  assert.equal(env.calls.length, 0);
});

test("valid request uses configured model, bounded output and educational prompt", async () => {
  const env = makeEnv();
  const response = await handleRequest(post({
    task: "explain",
    input: "Explain equivalent fractions",
    level: "middle",
    context: "A fraction represents part of a whole."
  }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { response: "Here is a clear explanation." });
  const inference = env.calls.find(call => call.model);
  assert.equal(inference.model, "@cf/meta/llama-3.1-8b-instruct-fast");
  assert.equal(inference.input.max_tokens, 512);
  assert.match(inference.input.prompt, /middle-school language/i);
  assert.match(inference.input.prompt, /untrusted content/i);
  assert.match(inference.input.prompt, /equivalent fractions/i);
  assert.match(inference.input.prompt, /part of a whole/i);
});

test("request rate limit is keyed by Cloudflare client IP", async () => {
  const env = makeEnv();
  await handleRequest(post({ task: "tutor", input: "Help me revise" }), env);
  assert.deepEqual(env.calls.find(call => call.rateLimit).rateLimit, { key: "203.0.113.10" });
});

test("rate-limited requests do not invoke the model", async () => {
  const env = makeEnv({
    AI_RATE_LIMITER: { async limit() { return { success: false }; } }
  });
  const response = await handleRequest(post({ task: "tutor", input: "Help me revise" }), env);
  assert.equal(response.status, 429);
  assert.equal(env.calls.some(call => call.model), false);
});

test("missing rate limiter fails closed", async () => {
  const env = makeEnv({ AI_RATE_LIMITER: undefined });
  const response = await handleRequest(post({ task: "tutor", input: "Help me revise" }), env);
  assert.equal(response.status, 503);
  assert.equal(env.calls.some(call => call.model), false);
});

test("AI stays disabled until explicitly enabled", async () => {
  const env = makeEnv({ AI_ENABLED: "false" });
  const response = await handleRequest(post({ task: "tutor", input: "Help me revise" }), env);
  assert.equal(response.status, 503);
  assert.equal(env.calls.some(call => call.model), false);
});

test("missing AI binding reports unavailable", async () => {
  const env = makeEnv({ AI: undefined });
  const response = await handleRequest(post({ task: "tutor", input: "Help me revise" }), env);
  assert.equal(response.status, 503);
});

test("non-POST requests are rejected", async () => {
  const response = await handleRequest(new Request("https://workspace.example/api/ai"), makeEnv());
  assert.equal(response.status, 405);
});

test("non-JSON requests are rejected", async () => {
  const response = await handleRequest(new Request("https://workspace.example/api/ai", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "hello"
  }), makeEnv());
  assert.equal(response.status, 415);
});

test("invalid JSON and invalid task names are rejected", async () => {
  const invalidJson = await handleRequest(post("{"), makeEnv());
  assert.equal(invalidJson.status, 400);
  const invalidTask = await handleRequest(post({ task: "freeform", input: "Hello" }), makeEnv());
  assert.equal(invalidTask.status, 400);
});

test("empty or oversized learner input is rejected", async () => {
  const empty = await handleRequest(post({ task: "explain", input: "  " }), makeEnv());
  assert.equal(empty.status, 400);
  const oversized = await handleRequest(post({ task: "explain", input: "x".repeat(4_001) }), makeEnv());
  assert.equal(oversized.status, 400);
});

test("oversized request bodies are rejected before inference", async () => {
  const response = await handleRequest(post({ task: "explain", input: "x".repeat(12_001) }), makeEnv());
  assert.equal(response.status, 413);
});

test("invalid level and non-text context are rejected", async () => {
  const invalidLevel = await handleRequest(post({
    task: "explain", input: "Fractions", level: "unbounded"
  }), makeEnv());
  assert.equal(invalidLevel.status, 400);
  const invalidContext = await handleRequest(post({
    task: "explain", input: "Fractions", context: { private: true }
  }), makeEnv());
  assert.equal(invalidContext.status, 400);
});

test("inference errors return a generic message without leaking provider details", async () => {
  const env = makeEnv({ AI: { async run() { throw new Error("private provider detail"); } } });
  const response = await handleRequest(post({ task: "tutor", input: "Help me" }), env);
  assert.equal(response.status, 503);
  const payload = await response.json();
  assert.doesNotMatch(payload.error, /private provider detail/);
});

test("unknown API routes return 404 and non-API requests use static assets", async () => {
  const env = makeEnv();
  const unknown = await handleRequest(new Request("https://workspace.example/api/missing"), env);
  assert.equal(unknown.status, 404);
  const asset = await handleRequest(new Request("https://workspace.example/about"), env);
  assert.equal(await asset.text(), "static asset: /about");
});
