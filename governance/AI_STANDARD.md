# AI capability standard

The package-based platform remains AI-agnostic. AI inference is provided through independently versioned provider and capability packages; application-specific prompts and workflows remain in the application.

## Architecture and ownership

- **Cloudflare AI provider** (`packages/providers/cloudflare-ai`) adapts the native Workers AI binding, trusted model configuration, response normalization and provider error handling.
- **AI capability** (`packages/capabilities/ai`) exposes provider-neutral internal `status()` and `generate({ messages, options })` services. It owns generic request validation and generation bounds, not application prompts or public routes.
- **Applications** own domain-specific prompts, user-data selection, output presentation and explicit persistence decisions. Browser clients cannot select a model or submit trusted system instructions.
- **Platform runtime** owns capability discovery, dependency resolution and service composition. It has no AI-specific provider or prompt logic.

The initial adapter uses native Cloudflare Workers AI role-based messages without an additional AI SDK. The initial default model is `@cf/meta/llama-3.1-8b-instruct-fast`; model changes require review against the model's current schema, quality and cost.

## Idea Garden reference experience

Idea Garden demonstrates improving an idea description, exploring an idea through practical directions/questions, and summarizing themes in a collection. The Worker loads records through the user-scoped data capability and composes fixed server-side prompts. AI suggestions are not saved unless the user explicitly applies an improvement. AI output is treated as untrusted text.

## Access, privacy and safeguards

- AI routes require a current Identity Hub session with a valid user ID and `isAnonymous === false`. Guest, missing and unauthenticated identities are denied server-side.
- Turnstile remains bot protection and is not treated as authentication, authorization, rate limiting or cost control.
- AI prompts, outputs and conversation history are not logged or persisted by the application.
- User content is untrusted prompt data. Trusted instructions are server-owned and separate from user content.
- Request messages, output tokens and output text are bounded; provider errors are normalized without leaking provider details.
- The application never exposes provider bindings or model configuration to browser code.

## Rollout and operational prerequisites

- Idea Garden enables AI only in the Development Preview via explicit `AI_ENABLED=true`. Production remains disabled unless a separate rollout is reviewed and approved.
- The initial implementation has no per-user rate limiting, usage accounting, aggregate cost controls or operator kill switch. Size limits and Turnstile do not prevent repeated inference or cap spend. Keep this as a narrow authenticated Preview demonstration; these controls are prerequisites before broad access or Production enablement.
- Review Cloudflare Workers AI model availability, limits and pricing before changing the model or enabling additional environments.

## Verification

Use deterministic fake providers for automated tests; tests must not invoke live inference. Preview verification must use the Turnstile-protected UI and a permanent account, and must confirm guest denial, user-scoped reads, explicit suggestion application, unavailable-provider behavior and absence of AI-history persistence.
