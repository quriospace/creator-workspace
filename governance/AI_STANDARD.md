# AI capability standard

The independently versioned `ai` capability provides optional educational AI for projects. It owns provider integration and exposes a small client package; projects must not add provider SDKs, model API keys or project-specific inference endpoints.

## Architecture and API

- Capability: `capabilities/ai/`, versioned independently and selected through exact `capability/ai/v1.0.0` pins.
- Client package: `@creator-workspace/ai`, imported from project source.
- Runtime API: `GET /api/capabilities/ai/status` and `POST /api/capabilities/ai/generate`.
- Provider: Cloudflare Workers AI; model selected by trusted Worker configuration.
- Persistence: none. Prompts and responses are not logged or stored.
- Fallback: none. Provider or limiter failures return an unavailable response; there is no paid-provider fallback.

Supported tasks are `explain`, `summarize`, `practice` and `tutor`. Learning levels are `primary`, `middle`, `secondary` and `general`. The server constructs the system prompt and validates all fields; clients cannot select a model or supply a system prompt. Use `ai.status()` to check bindings without inference and `ai.generate()` for a request. Handle `AIError` and provide loading, retry, unavailable and rate-limited UI states.

## Safeguards and privacy

- Request bodies are limited to 12 KB; input and reference material are each limited to 4,000 characters.
- Model output is limited to 512 tokens and 8,000 response characters.
- Cloudflare rate limiting is configured for five requests per minute per client IP key. All PR Preview Workers share one Preview namespace, so a matching IP key shares quota across Preview deployments; Production uses a separate namespace. The limiter is approximate, not a strict global spending cap.
- Missing or failing rate-limiter bindings fail closed.
- The prompt is age-aware, treats learner input as untrusted, and avoids unsafe or inappropriate instructions. Prompt guidance is not a guarantee of model correctness or safety; projects must display output responsibly and encourage checking important schoolwork with trusted learning material.
- Do not send student names, contact details, exact locations, credentials or unrelated personal information. The capability stores no conversation history.

The endpoint is publicly reachable when enabled. Rate limiting is not authentication. Add suitable identity or bot protection before enabling AI for a broad public audience.

## Cost and configuration

The root `wrangler.jsonc` declares the Production Workers AI binding, rate-limiter binding, model and `AI_ENABLED=false`; Production inference remains disabled. PR Preview uses a separate trusted generated configuration that sets `AI_ENABLED=true`, attaches the Workers AI binding, and requires `PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID`. That one Preview-only namespace is shared by all PR Preview Workers and must never be the Production namespace. Builds, status checks and CI do not invoke inference; inference occurs only when a project calls `ai.generate()`.

Cloudflare Workers AI includes a daily free allocation; Workers Free stops inference after that allocation, while Workers Paid may bill overage. Confirm the account plan and current Cloudflare pricing before enabling AI. Do not assume the free allocation is a hard spending cap on Workers Paid.

## Deployment boundaries

The capability is composed only for projects that pin it. Preview uses the prospective PR source and trusted Preview Worker configuration; every PR Preview receives the AI binding and Preview-only rate limiter once the Preview integration is active. The rate-limit namespace is shared across PRs, while each PR retains its existing separate Worker deployment and URL. Production resolves immutable project and capability tags from the selected portfolio and keeps AI disabled. Idea Garden remains off the Production portfolio, so its AI integration is not exposed in Production until a separate publication decision selects that project.

The Worker configuration change in the AI capability PR triggers the normal post-merge Production workflow. That deployment verifies the updated trusted Worker configuration, but does not by itself publish Idea Garden or activate its capability route in Production.
