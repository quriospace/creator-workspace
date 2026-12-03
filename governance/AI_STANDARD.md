# Kit AI standard

Kit AI is the optional, shared AI capability for projects created from Creator Workspace Kit. It keeps provider integration in the workspace Worker and gives projects a small, provider-independent TypeScript client.

## Architecture

- **Project client:** `starter/react-vite/src/lib/kit-ai.ts`, copied into newly created React/Vite projects.
- **Same-origin API:** `POST /api/ai` and `GET /api/ai/status`.
- **Runtime:** the existing portfolio Cloudflare Worker, using its Workers AI binding.
- **Provider:** Cloudflare Workers AI, with the model selected by the trusted Worker configuration.
- **Persistence:** none. The Kit AI endpoint does not store prompts, reference material, or responses.
- **Fallback:** none. If the AI binding, rate limiter, or provider is unavailable, the request fails with a clear error; it never switches to a paid external provider.

Projects must use the shared client rather than calling Cloudflare or a model provider directly. Provider-specific code belongs in the kit Worker.

## Client contract

Import `kitAI` from `src/lib/kit-ai`:

```ts
const answer = await kitAI.generate({
  task: "explain",
  input: "Explain equivalent fractions",
  level: "middle"
});
```

Supported tasks:

| Task | Purpose |
|---|---|
| `explain` | Explain a concept in small steps with an example |
| `summarize` | Summarize supplied learning material |
| `practice` | Generate three practice questions and an answer key |
| `tutor` | Answer a learner's question with supportive teaching |

Supported learning levels are `primary`, `middle`, `secondary`, and `general`. The server validates every field and constructs the model prompt; clients cannot submit a system prompt or choose an arbitrary model.

Use `kitAI.status()` to check whether the Worker has the required bindings without spending inference usage. Handle `KitAIError` and provide loading, retry, unavailable, and rate-limited UI states. Pass an `AbortSignal` when a request should be cancelled.

## Worker protections

- The bundled client uses same-origin JSON requests; no provider key or privileged credential is sent to the browser. The endpoint itself is publicly reachable, and CORS is not authentication.
- Request bodies are limited to 12 KB; learner input and reference material are each limited to 4,000 characters.
- The model response is capped at 512 tokens.
- The Worker applies a Cloudflare Rate Limiting binding of five requests per minute per client IP and Cloudflare location.
- If the rate-limiter binding fails, inference fails closed.
- Prompts and responses are not written to application logs or persisted by the kit.
- The prompt requires age-appropriate educational behavior, treats learner content as untrusted, and refuses unsafe requests. Prompt instructions are a safety layer, not a guarantee that model output is always correct or safe; projects must display AI output responsibly.

Cloudflare's Rate Limiting API is approximate and location-scoped. It is an abuse-control measure, not a strict global quota or a guarantee against all automated use. Before opening a project to a broad public audience, add suitable identity or bot protection for that project.

## Cost and account requirements

Workers AI currently includes 10,000 Neurons per day at no charge. The daily allowance resets at 00:00 UTC. On Workers Free, inference stops when the free allowance is exhausted. On Workers Paid, usage above the free allowance is billed at Cloudflare's published rate.

AI is disabled by default, so this PR does not initiate inference. To preserve a strict no-additional-inference-cost requirement when enabling it, keep the account on Workers Free and do not enable a paid fallback or prepaid AI Gateway credits. If the account is on Workers Paid, do not assume the free allocation is a hard spending cap. Check current Cloudflare pricing and account plan before enabling AI for real users.

The AI binding itself does not invoke a model. Inference usage occurs only when `AI_ENABLED` is `true` and a project calls `kitAI.generate()`. Builds, previews, and `kitAI.status()` do not run inference.

## Configuration and deployment

The root `wrangler.jsonc` declares:
- `AI`: the Workers AI binding.
- `AI_RATE_LIMITER`: the request limiter.
- `AI_MODEL`: the configured model identifier.
- `ASSETS`: the static asset binding used by the Worker.

No AI API key, external account, separate database, or new paid service is required. The root Worker is deployed through the existing GitHub Actions + Wrangler production workflow. The existing PR Preview deployment intentionally uses trusted default-branch Worker code rather than executing untrusted PR Worker code with Cloudflare deployment credentials; therefore, a newly introduced Worker route is covered by CI unit and Wrangler dry-run checks before merge, and becomes available in hosted deployments after the trusted Worker change is merged and deployed.

## Privacy and project responsibilities

Send only the minimum learning content needed for a request. Do not send student names, contact details, exact locations, credentials, or unrelated personal information. Model requests are processed by Cloudflare Workers AI. The kit does not save a conversation history; a project that wants history must design that feature separately and explain its retention and deletion behavior.

AI can make mistakes. Study Desk and other projects must encourage learners to verify important answers against their school material and teacher guidance. Do not present generated content as a guaranteed correct answer.
