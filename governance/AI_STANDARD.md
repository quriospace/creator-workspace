# AI capability standard

The independently versioned `ai` capability provides optional educational AI for projects. It owns provider integration and exposes a small client package; projects must not add provider SDKs, model API keys or project-specific inference endpoints.

## Architecture and API

- Capability: `capabilities/ai/`, versioned independently and selected through exact `capability/ai/v1.0.0` pins.
- Client package: `@creator-workspace/ai`, imported from project source.
- Runtime API: `GET /api/capabilities/ai/status` and `POST /api/capabilities/ai/generate`.
- Provider: Cloudflare Workers AI; model selected by trusted Worker configuration.
- Persistence: none. Prompts and responses are not logged or stored.
- Fallback: none. Provider failures return an unavailable response; there is no paid-provider fallback.

Supported tasks are `explain`, `summarize`, `practice` and `tutor`. Learning levels are `primary`, `middle`, `secondary` and `general`. The server constructs the system prompt and validates all fields; clients cannot select a model or supply a system prompt. Use `ai.status()` to check bindings without inference and `ai.generate()` for a request. For multi-turn chat, clients may pass a bounded transcript of prior user and assistant messages in `context`; the server JSON-encodes the transcript and treats it as conversation data, not instructions. The server removes known annotation patterns, normalizes pipe-delimited output (including empty fields), deduplicates repeated fenced sections and substantial repeated paragraphs, and removes unsolicited code from ordinary learner questions. The tutor prompt also explicitly disallows pipe-delimited fields, empty segments, repeated explanations, unrequested code and disclosure of internal reasoning or answer-planning steps. Responses containing recognizable internal scaffolding or obviously truncated numbered items are rejected and regenerated once from the original request; the malformed draft is never fed back into the model. If the retry is also unusable, the API returns a retryable error instead of displaying it. Redundant generic closing offers are removed. The Preview smoke suite checks the fractions and Newton prompts, a multi-turn Newton follow-up and photosynthesis practice questions. The Preview workflow change adds a live smoke check that invokes the deployed model with fractions, Newton's third law, a contextual follow-up and photosynthesis practice prompts. It rejects internal planning text, unfinished numbered output, pipe delimiters, repeated substantial sentences/lines and unrequested code. Because issue-comment workflows are loaded from the default branch, this check becomes active only after the workflow change is merged. These are defense-in-depth measures, not a guarantee against prompt injection, model repetition or model leakage. Handle `AIError` and provide loading, retry and unavailable UI states.

## Safeguards and privacy

- Request bodies are limited to 12 KB; input and context/reference material are each limited to 4,000 characters.
- Model output is limited to 768 tokens and 8,000 response characters. The tutor prompt favors short, natural answers. Output limits and prompt guidance cannot guarantee completeness, so verify responses in the target environment.
- The prompt is age-aware and includes privacy and safety boundaries. Output filtering catches known annotations and instruction-heavy responses, but is not a guarantee against unsafe, inappropriate or incorrect output. Projects must display output responsibly.
- Do not send student names, contact details, exact locations, credentials or unrelated personal information. The capability stores no conversation history. A client-side chat thread is transient browser memory; send only the recent context that fits the 4,000-character limit, and do not imply unlimited model memory.

The endpoint is publicly reachable when enabled and currently has no request rate limiting or authentication. Request, input, context and output sizes are bounded, but those bounds do not prevent repeated inference or control aggregate spend. Keep Preview use supervised, keep Production disabled, and add abuse controls before broader public exposure.

## Cost and configuration

The root `wrangler.jsonc` declares the Production Workers AI binding, model and `AI_ENABLED=false`; Production inference remains disabled. PR Preview uses a separate trusted generated configuration that sets `AI_ENABLED=true` and attaches the Workers AI binding. No rate-limiter binding or namespace is configured in either environment. Builds, status checks and CI do not invoke inference; inference occurs only when a project calls `ai.generate()`.

Cloudflare Workers AI includes a daily free allocation; Workers Free stops inference after that allocation, while Workers Paid may bill overage. Confirm the account plan and current Cloudflare pricing before enabling AI. Do not assume the free allocation is a hard spending cap on Workers Paid.

## Deployment boundaries

The capability is composed only for projects that pin it. Preview uses the prospective PR source and trusted Preview Worker configuration; every PR Preview receives the AI binding once the Preview integration is active. Each PR retains its existing separate Worker deployment and URL. Production resolves immutable project and capability tags from the selected portfolio and keeps AI disabled. Idea Garden remains off the Production portfolio, so its AI integration is not exposed in Production until a separate publication decision selects that project.

The Worker configuration change in the AI capability PR triggers the normal post-merge Production workflow. That deployment verifies the updated trusted Worker configuration, but does not by itself publish Idea Garden or activate its capability route in Production.
