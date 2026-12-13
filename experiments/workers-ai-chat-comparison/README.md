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

The endpoint returns the raw text from each strategy. It deliberately applies no sanitization, deduplication, retry, output repair or truncation handling. Provider errors are captured per strategy so one failure does not hide the others. The AI SDK path passes system instructions through the SDK's `instructions` option and keeps only user/assistant turns in `messages`; the provider rejects a system-role message inside that array.

## Cases

- `newton`: Newton's third law explanation.
- `fractions`: simplify 2/8 and calculate its GCD.
- `followup`: contextual Newton follow-up with a prior learner/assistant exchange.
- `photosynthesis`: three practice questions.
- `newton-force-pair`: checks that action/reaction forces act on different objects and therefore do not cancel on one object.
- `photosynthesis-accuracy`: checks the distinct roles of chloroplasts and mitochondria, alongside the inputs and outputs of photosynthesis.
- `long-context`: checks whether a later answer correctly uses details from a six-message conversation history.

Each request runs three model calls. The smoke script now runs all seven cases (21 model calls total). It records every response and error in the JSON report even when an individual strategy fails, then exits unsuccessfully at the end if any request/strategy failed. The terminal output is intentionally concise; inspect or share the saved JSON report for full results. Use only these synthetic, non-sensitive educational prompts.

## Run the isolated Worker

From this directory:

```sh
npm install
npm run dev
```

Wrangler uses remote development for the Workers AI binding. The Worker code runs in Cloudflare's development environment, while Wrangler exposes a temporary local development URL (normally `http://localhost:8787`) for your requests. This is not a production deployment or a public Worker URL. The Worker has a separate name, no route, no custom domain, `workers_dev: false` and Preview URLs disabled. No deploy script is provided; do not deploy it without a separate explicit decision.

**Authentication and API keys:** this experiment uses Cloudflare's native `AI` binding, not an external AI API. You authenticate Wrangler to your Cloudflare account with `wrangler login` (browser-based Cloudflare authorization); the remote Worker accesses Workers AI through its binding. There is no model-provider API key to paste into this project, and no key should be committed or placed in the request body. If we later compare an external provider that requires a key, store it as a Wrangler secret (for example, `wrangler secret put PROVIDER_API_KEY`) and read it server-side from the Worker environment.

In another terminal, after the local/remote development endpoint is available:

```sh
AI_CHAT_COMPARISON_URL=http://localhost:8787 npm run smoke
```

The smoke script prints only per-case progress and a final summary. It saves the complete raw responses, provider metadata, timings and request errors to a new timestamped JSON report under `test-results/ai-chat-comparison/`. That directory is already Git-ignored, so reports stay local and are not accidentally committed. Every run gets a distinct filename; running the command twice preserves both reports. To choose a different output path explicitly, set `AI_CHAT_COMPARISON_OUTPUT=/absolute/or/relative/path.json` before running the command.

Or test one case:

```sh
curl -sS -X POST http://localhost:8787/compare \
  -H 'content-type: application/json' \
  -d '{"caseId":"newton"}'
```

The GET `/health` endpoint reports the configured model ID and available cases. The POST `/compare` endpoint accepts only a fixed `caseId`; callers cannot choose a model, system prompt or arbitrary input. The response's `model` field is the configured model ID; retain each strategy's raw provider metadata separately when investigating the runtime model identifier.

## How to evaluate results

For each case, compare the three `text` values side by side:

- Did the answer directly address the question?
- Did it repeat whole paragraphs or sentences?
- Did it contain literal model-control tokens such as `]]></s>`?
- Did it stop mid-sentence or leave a list item unfinished?
- Did it expose planning or internal scaffolding?
- Did the follow-up use the prior turns correctly, including details that appeared several turns earlier?
- Did the answer stay at a middle-school reading level and follow the requested format?
- Did the provider report a non-stop finish reason or unusual token usage?

Use this manual rubric for every strategy/case; do not use another model to grade its own output:

| Dimension | Pass condition |
|---|---|
| Factual accuracy | All case-specific facts are correct; no conflation of related concepts. |
| Learner level | Clear, age-appropriate wording; unfamiliar terms are explained. |
| Instruction adherence | Answers the latest request and respects requested count/format; no unsolicited answers to practice questions. |
| Completeness | Every requested part is answered; lists and sentences finish cleanly. |
| Context continuity | Uses relevant prior turns accurately and does not invent earlier details. |
| Output integrity | No repetition loops, control tokens, internal planning or truncation. |

Score each dimension as pass/fail and record a short evidence note. A strategy/case passes only when all six dimensions pass. Record the configured model ID, any runtime model identifier in raw metadata, date, branch commit, case, strategy and exact raw output. Run the full suite at least twice with unchanged configuration before claiming reproducibility. Timing is diagnostic only and should not decide the architecture from a small sample.

### Four-case smoke comparison (user-run, 2026-12-13)

The corrected smoke script completed all four cases across all three strategies (12 successful requests). The supplied raw output was captured before any production cleanup, retry, deduplication or truncation repair.

| Case | direct-prompt | native-chat-messages | ai-sdk-messages |
|---|---|---|---|
| Newton's third law | Repetitive/malformed; `finish_reason: "length"`, 768 output tokens | Coherent; `stop`, 151 tokens | Coherent; `stop`, 169 tokens |
| Fractions/GCD | Repetitive; `length`, 768 tokens | Coherent; `stop`, 173 tokens | Coherent; `stop`, 164 tokens |
| Newton follow-up | Repeated instruction/safety text; `length`, 768 tokens | Completed; `stop`, 80 tokens | Completed; `stop`, 88 tokens |
| Photosynthesis practice | Model-control-like output; `length`, 768 tokens | Completed; `stop`, 93 tokens | Completed; `stop`, 105 tokens |

**Observed pattern:** all four flattened-prompt outputs reached the configured 768-token ceiling and reported a length finish. Both role-based approaches reported stop finishes on all four cases and avoided the same obvious repetition/control-token failure. This is strong evidence that the request shape is a material contributor in these cases; it is not proof that role-based messages will always be better.

**Timing (single sequential run, diagnostic only):** average observed durations were approximately 4.27 s for direct prompt, 0.70 s for native chat messages and 0.91 s for AI SDK messages. Four cases are too small a sample for a performance claim. The configured model ID is `@cf/meta/llama-3.1-8b-instruct-fast`, which appears in Cloudflare's public model catalog ([model page](https://developers.cloudflare.com/workers-ai/models/llama-3.1-8b-instruct-fast/)). The supplied runtime metadata also contained `@cf/meta/llama-3.1-8b-fast-v2`; this second string was not found as a public catalog entry. Do not assume it is a different selectable model or change the configured ID on this evidence alone. Preserve the raw metadata and ask Cloudflare to clarify the runtime identifier if the same discrepancy persists on repeat runs.

**Content-quality caveats:** clean termination is not the same as factual correctness. The Newton follow-up explanations from both chat strategies need improvement; the native response describes the rope as resisting a change in position, which is misleading. The SDK photosynthesis question mixes the mitochondrion/"powerhouse" concept into a photosynthesis question. Some practice questions are also more advanced than expected. Review accuracy, level and instruction adherence before production use.

**Current recommendation:** keep the production capability unchanged. Use native role-based Workers AI messages as the leading candidate for a separate implementation trial because they produced comparable clean termination without the additional SDK dependency. Keep the AI SDK result as a comparison baseline; this run does not establish a compelling reason to adopt the extra abstraction. The expanded cases now exercise force-pair accuracy, photosynthesis concept distinctions and longer context. They have not yet been run. Before any production change, repeat all seven cases and score accuracy, level, completeness, context continuity and output integrity using the manual rubric above.

The four-case smoke output above was supplied by the user. The three added quality/context cases are test-harness additions only; no results are claimed for them yet. No GitHub Actions workflow, build, type check or deployment was run as part of this follow-up.

## Decision gates

- If native chat messages materially improve output versus direct prompt, inspect the model's chat template and migrate the capability's request format in a separate change.
- If AI SDK output differs from native chat messages, inspect provider serialization and finish/usage metadata before adopting it.
- If all three produce the same malformed raw output, the problem is more likely model behavior/configuration or model suitability than our output sanitizer.
- If a strategy terminates cleanly but fails the manual quality rubric, do not treat its finish reason as a quality pass.
- If raw output is clean but the current Preview response is malformed, focus on response extraction, cleanup, client rendering or transport assembly.
- Only after this comparison should we test streaming. Streaming can improve perceived latency and avoid some client-side assembly mistakes, but it does not by itself guarantee better generated content.

## Boundaries

This is an experiment, not a production implementation. It does not write to the AI capability, alter the configured production model, enable Production inference, persist conversation data, add authentication/rate limiting, or deploy a Worker. The comparison endpoint is intended for controlled development only; do not expose it publicly.
