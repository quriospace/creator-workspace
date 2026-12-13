# AI capability standard

QurioSpace AI uses two independently versioned capabilities. The platform runtime remains AI-agnostic.

## Architecture

- AI Inference (capabilities/ai-inference/) is an optional technical capability. It owns the provider-neutral message/generation contract, trusted provider configuration, Native Workers AI adapter, normalized responses/errors and common request bounds.
- Learning Assistant (capabilities/learning-assistant/) is the educational domain capability. It depends on an exact AI Inference version and owns educational tasks, learning levels, age-appropriate behaviour, trusted instructions, safety policy, response cleanup and learner-facing validation. Its composable, versioned instruction assets are maintained under capabilities/learning-assistant/instructions/.
- Projects consume Learning Assistant. They must not import AI Inference directly, choose providers/models, add provider SDKs or construct trusted system instructions.
- Platform runtime owns dependency resolution and service composition only; no AI-specific types or provider logic belong there.

## Service contracts

AI Inference exposes an internal server service:
- status() reports whether inference is enabled and its configured provider is available without making a model call.
- generate({ messages, options }) accepts role-based system, user and assistant messages and returns normalized text, finish reason and usage when supplied.
- Model selection is trusted Worker configuration. Callers cannot select providers, models, endpoints or credentials.
- The initial adapter is Native Workers AI role-based messages, selected for simplicity and no additional provider SDK. PR #40 remains the experiment record; no second adapter is maintained.

Learning Assistant exposes the client package @creator-workspace/learning-assistant:
- learningAssistant.status() checks availability.
- learningAssistant.generate({ task, input, level?, context? }) supports explain, summarize, practice and tutor.
- Runtime routes are /api/capabilities/learning-assistant/status and /api/capabilities/learning-assistant/generate.
- The capability depends on AI Inference through its exact manifest pin; projects depend only on Learning Assistant.
- Safety, task, learning-level, response and retry guidance are composed from the versioned instruction asset module. Update the capability version and changelog when instruction behaviour changes.

## Safety, privacy and access

- Educational safety instructions and learner-facing response validation belong to Learning Assistant, not AI Inference.
- Learner messages and prior conversation are untrusted user content, separate from trusted system instructions.
- Request bodies, input, context and output are bounded. Invalid or obviously unfinished responses receive one bounded retry from the original trusted messages; malformed drafts are never fed back into the model.
- Prompts, responses and conversation history are not logged or persisted. Client-side transcripts are transient and bounded.
- Shared Turnstile protection from PR #41 applies to project and shared capability APIs by default. Turnstile is bot protection, not identity, authorization or rate limiting.
- AI-specific rate limiting, usage accounting, aggregate cost controls and a kill switch remain required before broad access.
- Production AI remains disabled unless separately configured and approved. Idea Garden remains unpublished.

## Verification

- Unit/contract tests use deterministic fake providers and do not call Cloudflare or a live model.
- Preview inference must be manually verified through the Turnstile-protected project UI; a direct unauthenticated HTTP smoke request is not an acceptable bypass.
- Verify task quality, follow-up context, output cleanup, unavailable/error states and protected API access.
- Review assembled artifacts to ensure provider bindings and trusted instructions are not exposed in client assets.
