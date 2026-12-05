# AI capability

The `ai` capability provides an optional educational AI client and server API backed by Cloudflare Workers AI. Projects opt in through an exact version pin in `project.json` and use the `@creator-workspace/ai` client package.

## Client

```ts
import { ai } from "@creator-workspace/ai";

const result = await ai.generate({
  task: "explain",
  input: "Explain equivalent fractions",
  level: "middle"
});
```

Tasks: `explain`, `summarize`, `practice` and `tutor`. Levels: `primary`, `middle`, `secondary` and `general`. Use `ai.status()` to check availability without invoking inference. `AIError.status` exposes the HTTP status for appropriate UI handling.

## Server contract and safeguards

The capability exposes `GET /api/capabilities/ai/status` and `POST /api/capabilities/ai/generate`. It uses the shared runtime's Cloudflare Workers AI and rate-limiter bindings. The model is selected by trusted Worker configuration; clients cannot provide a system prompt or model name.

Requests are limited to 12 KB, input and reference text to 4,000 characters each, and output to 512 model tokens. Requests use a five-per-minute Cloudflare rate limit keyed by client IP. The Preview namespace is shared across all PR Preview Workers, so matching IP keys share quota across previews; Production uses its own namespace. Rate limiting is approximate, not a strict global spending cap. A missing or failing limiter fails closed. Prompts and responses are not logged or persisted by this capability.

The educational prompt is age-aware and treats supplied text as untrusted, but model instructions are not a guarantee of safe or correct output. Projects must review output presentation and encourage learners to verify important information. Do not send names, contact details, exact locations, credentials or unrelated personal information.

Production remains disabled with `AI_ENABLED=false`. PR Preview is configured separately: after the Preview integration change is active, every PR Preview enables the Workers AI binding and this endpoint by default, protected by a dedicated Preview-only rate-limit namespace shared across previews. The Preview URL and endpoint are public; rate limiting is approximate, not authentication or a hard global spending cap. Monitor usage and keep Preview demos supervised. Check the Cloudflare account plan and current Workers AI pricing before enabling inference in any environment. Workers Free stops inference after the included daily allocation; Workers Paid can incur overage charges.

The capability does not store chat history and has no paid-provider fallback.
