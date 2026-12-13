# Workers AI chat architecture comparison

This is an isolated experiment based on Cloudflare's official chat examples. It does not change the production AI capability, Idea Garden, or PR #17.

## Why this exists

The current capability calls `env.AI.run(model, { prompt, ... })` with one flattened prompt string, then applies response cleanup and validation. The learner-visible defects could originate in model generation, prompt serialization, response extraction, or the cleanup layer. The current API does not preserve raw model output for diagnosis.

Cloudflare's official examples demonstrate two alternatives:

- The [LLM Chat App Template](https://github.com/cloudflare/templates/tree/main/llm-chat-app-template) calls `env.AI.run()` with role-based `messages` and streams the returned SSE response.
- The [Cloudflare Workers AI example](https://github.com/cloudflare/ai/tree/main/examples/workers-ai) uses `workers-ai-provider`, the Vercel AI SDK, `convertToModelMessages()` and `streamText()`.
- The [Cloudflare Agents AI Chat example](https://github.com/cloudflare/agents/tree/main/examples/ai-chat) uses `AIChatAgent`, `streamText()`, role-based messages, pruning and resumable streaming.

The Agents example adds durable conversation infrastructure; this experiment intentionally does not adopt Durable Objects or persistence.

## Compared strategies

All strategies use the same configured model, system instructions, case history, temperature (0.1) and output limit (768 tokens). Each strategy runs sequentially to avoid introducing parallel request contention.

1. **direct-prompt** — reproduces the current capability's single-prompt shape: system instructions and serialized conversation data are combined into one `prompt`.
2. **native-chat-messages** — sends the same system instructions and conversation as role-based `messages` directly to `env.AI.run()`, following Cloudflare's basic template.
3. **ai-sdk-messages** — sends those same role-based messages through `generateText()` and `workers-ai-provider`, following Cloudflare's Workers AI SDK example.

The endpoint returns the raw text from each strategy. It deliberately applies no sanitization, deduplication, retry, output repair or truncation handling. Provider errors are captured per strategy so one failure does not hide the others.

## Cases

- `newton`: Newton's third law explanation.
- `fractions`: simplify 2/8 and calculate its GCD.
- `followup`: contextual Newton follow-up with a prior learner/assistant exchange.
- `photosynthesis`: three practice questions.

Each request runs three model calls. The smoke script runs all four cases (12 model calls total). Use only these generic prompts or other synthetic, non-sensitive content.

## Run the isolated Worker

From this directory:

```sh
npm install
npm run dev
```

Wrangler uses remote development for the Workers AI binding. The Worker has a separate name, no route, no custom domain, `workers_dev: false` and Preview URLs disabled. No deploy script is provided; do not deploy it without a separate explicit decision.

In another terminal, after the local/remote development endpoint is available:

```sh
AI_CHAT_COMPARISON_URL=http://localhost:8787 npm run smoke
```

Or test one case:

```sh
curl -sS -X POST http://localhost:8787/compare \
  -H 'content-type: application/json' \
  -d '{"caseId":"newton"}'
```

The GET `/health` endpoint reports the selected model and available cases. The POST `/compare` endpoint accepts only a fixed `caseId`; callers cannot choose a model, system prompt or arbitrary input.

## How to evaluate results

For each case, compare the three `text` values side by side:

- Did the answer directly address the question?
- Did it repeat whole paragraphs or sentences?
- Did it contain literal model-control tokens such as `]]></s>`?
- Did it stop mid-sentence or leave a list item unfinished?
- Did it expose planning or internal scaffolding?
- Did the follow-up use the prior turn correctly?
- Did the provider report a non-stop finish reason or unusual token usage?

Record the model ID, date, case, strategy and exact raw output. Repeat a case before drawing conclusions; one response is not a quality benchmark. Timing is diagnostic only and should not decide the architecture from a single run.

## Decision gates

- If native chat messages materially improve output versus direct prompt, inspect the model's chat template and migrate the capability's request format in a separate change.
- If AI SDK output differs from native chat messages, inspect provider serialization and finish/usage metadata before adopting it.
- If all three produce the same malformed raw output, the problem is more likely model behavior/configuration or model suitability than our output sanitizer.
- If raw output is clean but the current Preview response is malformed, focus on response extraction, cleanup, client rendering or transport assembly.
- Only after this comparison should we test streaming. Streaming can improve perceived latency and avoid some client-side assembly mistakes, but it does not by itself guarantee better generated content.

## Boundaries

This is an experiment, not a production implementation. It does not write to the AI capability, alter the configured production model, enable Production inference, persist conversation data, add authentication/rate limiting, or deploy a Worker. The comparison endpoint is intended for controlled development only; do not expose it publicly.
