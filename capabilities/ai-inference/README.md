# AI Inference capability

AI Inference is an optional, server-side technical capability. It exposes a provider-neutral `generate()` service for other capabilities to consume through trusted runtime composition. It does not expose a public HTTP inference route.

## Contract

- Messages use the canonical `system | user | assistant` roles and string content.
- Generation options are limited to temperature and maximum output tokens.
- Results normalize generated text, finish reason and token usage when the provider supplies them.
- Errors use stable categories and a retryable flag; provider-specific errors and payloads are not exposed.
- Provider selection, model selection and credentials are trusted server configuration, never caller-controlled.

## Initial adapter decision

The initial adapter uses Native Workers AI role-based `messages`. PR #40's two expanded comparisons showed clean termination for both Native Workers AI messages and the AI SDK path, without a reliable latency winner. Native Workers AI is selected as the smallest implementation that meets current needs: it avoids an additional provider SDK and uses the platform's existing binding. This is a pragmatic initial choice, not a claim that it is universally faster or more accurate. A second adapter should be added only for a concrete portability or capability requirement.

## Availability

The internal service exposes `status()` so domain capabilities can check whether inference is enabled and its configured adapter is available without making a model call. `generate()` throws normalized errors when disabled, unconfigured or unavailable.

## Safety and limits

- Disabled unless `AI_ENABLED=true`.
- Model comes from trusted `AI_MODEL`, with a conservative default.
- Maximum 40 messages, 12,000 aggregate message characters and 1,024 output tokens.
- No prompt/response logging, persistence, public route, streaming, tool calling or browser-side provider access.
- Provider errors are normalized without returning raw provider payloads.
- This capability does not implement authentication, rate limiting, usage accounting or aggregate cost controls. It must not be exposed broadly until those controls are integrated. Request bounds are not abuse prevention or a spend cap.

The capability is registered as an optional, server-side technical capability. It is composed only when a trusted consumer declares an exact dependency pin; Learning Assistant is the planned first domain consumer.

The capability is intentionally domain-neutral. Educational instructions, age-aware behaviour, learning workflows and learner-facing output validation belong in Learning Assistant.
