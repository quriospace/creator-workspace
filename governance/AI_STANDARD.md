# Legacy workspace AI capability standard

> Legacy workspace guidance: this describes the root `capabilities/` and `projects/` AI implementation. New package applications use the provider/capability contracts in `packages/capabilities/`, `packages/providers/` and `docs/CREATOR_WORKSPACE_ARCHITECTURE.md`.

QurioSpace AI is implemented as two independently versioned capabilities. The platform runtime remains AI-agnostic.

## Architecture and ownership

- **AI Inference** (`capabilities/ai-inference/`) is an optional technical capability. It owns the provider-neutral role-based generation contract, trusted provider/model configuration, provider adapter boundary, Native Workers AI adapter, normalized responses/errors and common inference bounds.
- **Learning Assistant** (`capabilities/learning-assistant/`) is the educational domain capability. It depends on an exact AI Inference version and owns explain, summarize, practice and tutor workflows; learning levels; trusted, composable instructions; age-appropriate behaviour; educational safety; response cleanup; learner-facing validation and bounded retry.
- **Projects** consume Learning Assistant through its supported client API. They must not import AI Inference directly, select providers/models, add provider SDKs or construct trusted system instructions.
- **Platform runtime** owns capability discovery, dependency resolution, lifecycle and service composition. AI message contracts, provider logic and inference execution do not belong there.

## Service contracts

AI Inference exposes an internal server service:

- `status()` reports whether inference is enabled and the configured provider is available without making a model call.
- `generate({ messages, options })` accepts role-based system, user and assistant messages and returns normalized text, finish reason and usage metadata when supplied.
- Provider and model selection come only from trusted Worker configuration.
- The initial and only maintained adapter is Native Workers AI role-based messages.

Learning Assistant exposes `@creator-workspace/learning-assistant`:

- `learningAssistant.status()` checks availability.
- `learningAssistant.generate({ task, input, level?, context? })` supports explain, summarize, practice and tutor.
- Routes are `/api/capabilities/learning-assistant/status` and `/api/capabilities/learning-assistant/generate`.
- Safety, task, learning-level, response and retry guidance is composed from versioned instruction assets. Behaviour-changing instruction updates require a capability version and changelog update.

## Safety, privacy and access

- Learner messages and prior conversation are untrusted user content, separate from trusted system instructions.
- Request bodies, input, context and output are bounded. Oversized output and provider-reported length stops are rejected and receive at most one retry from the original trusted messages; no validated response is silently sliced. Malformed drafts are never fed back into the model.
- Teen safety instructions explicitly prohibit self-harm methods, plans, encouragement and concealment advice; disclosures receive supportive trusted-adult escalation guidance.
- Prompts, responses and conversation history are not logged or persisted. Project-side transcripts are transient and bounded.
- Shared Turnstile protection applies to project and capability APIs by default. Turnstile is bot protection, not identity, authorization, rate limiting or cost control.
- AI-specific rate limiting, usage accounting, aggregate cost controls and an operator-controlled kill switch are not implemented. They are prerequisites before broad access.
- Production AI remains disabled unless separately configured and approved. Idea Garden remains unpublished.

### Future authentication and authorization direction

- Authentication and approved-user enforcement should eventually be provided at the shared capability/runtime boundary, not implemented independently by individual projects or improvised specifically for Idea Garden.
- The shared boundary should establish a verified principal and consistently enforce the applicable authentication and approval policy before protected capability execution. Project-specific experiences may configure or consume that shared policy, but should not recreate the enforcement mechanism.
- This is an architectural direction only. It is not implemented by the current AI capability work; Turnstile remains bot verification and the current anonymous demo flow is not approved-user enforcement.

## Verification

- Capability tests use deterministic fake providers and do not call Cloudflare or a live model.
- Verify Preview inference through the Turnstile-protected project UI; do not bypass the gate with direct unauthenticated requests.
- Manual checks should cover a normal chat request, contextual follow-up, practice output, new-chat/reset behaviour and unavailable/error handling.
- Review assembled artifacts to ensure provider bindings and trusted instructions are not exposed in client assets.
