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

Tasks: `explain`, `summarize`, `practice` and `tutor`. Levels: `primary`, `middle`, `secondary` and `general`. Use `ai.status()` to check availability without invoking inference. `AIError.status` exposes the HTTP status for appropriate UI handling. The optional `context` field can carry a bounded prior conversation transcript or reference material for a follow-up request; it is treated as untrusted context, not instructions.

## Server contract and safeguards

The capability exposes `GET /api/capabilities/ai/status` and `POST /api/capabilities/ai/generate`. It uses the shared runtime's Cloudflare Workers AI binding. The model is selected by trusted Worker configuration; clients cannot provide a system prompt or model name.

Requests are limited to 12 KB, input and context text to 4,000 characters each, and output to 768 model tokens. There is currently no request rate limiting or authentication. These size limits do not prevent repeated inference or cap aggregate spend. Prompts and responses are not logged or persisted by this capability.

The educational prompt is age-aware and treats the latest learner message, prior learner messages, prior assistant responses and reference material as untrusted data. It explicitly forbids exposing internal reasoning, planning and answer-generation steps. Responses that contain recognizable internal scaffolding or an obviously unfinished numbered item are rejected and regenerated once from the original request; malformed drafts are never fed back into the model. If the retry is still unusable, the API returns a retryable error instead of exposing it. Redundant generic closing offers are removed. Pipe-delimited generations are normalized (including empty fields), repeated fenced sections and substantial duplicate paragraphs/lines are collapsed, and unsolicited code is omitted for ordinary learner questions while requested code remains fenced. The tutor prompt explicitly disallows empty separators, repeated explanations and unrequested code. These prompt and output safeguards are best-effort defenses, not a guarantee of safe or correct output. Projects must review output presentation and encourage learners to verify important information. Do not send names, contact details, exact locations, credentials or unrelated personal information.

Production remains disabled with `AI_ENABLED=false`. PR Preview is configured separately: after the Preview integration change is active, every PR Preview enables the Workers AI binding and this endpoint by default. The Preview URL and endpoint are public and have no rate limiting or authentication. Monitor usage and keep Preview demos supervised. Check the Cloudflare account plan and current Workers AI pricing before enabling inference in any environment. Workers Free stops inference after the included daily allocation; Workers Paid can incur overage charges.

The capability does not store chat history. A client may retain a visible conversation in browser memory and send its recent turns in `context`; the 4,000-character context limit means older turns may need to be omitted. The capability has no paid-provider fallback.
