# Application AI

## Package boundaries

The package-based runtime remains AI-agnostic.

- `@creator-workspace/provider-cloudflare-ai` adapts the native Cloudflare Workers AI binding. It owns the model identifier, provider request mapping, response normalization and provider error isolation.
- `@creator-workspace/capability-ai` exposes the provider-neutral internal `ai.status()` and `ai.generate({ messages, options })` services. It validates role-based messages and bounded generation options. It has no public HTTP routes.
- Applications own domain prompts, domain data selection, user-facing workflows and explicit persistence decisions. They call the AI capability from server-side handlers and must not let browsers choose the model or trusted system instructions.
- The platform runtime only composes declared capabilities and host services; it contains no AI-specific behavior.

The package-based path uses Native Workers AI role-based messages and does not add an AI SDK dependency. The earlier `capabilities/ai-inference` and experimental `capabilities/ai` implementations are historical/legacy workspace code; package-based apps use the new provider and capability packages.

## Idea Garden demonstration

Idea Garden offers three AI-assisted actions:

1. **Improve an idea** — generate a clearer, more actionable description while preserving the original until the user explicitly applies the suggestion.
2. **Explore an idea** — propose three practical directions, experiments or questions.
3. **Summarize a collection** — identify themes, connections and promising next steps from up to the 20 most recently created ideas in that collection.

The Worker fetches each idea/collection through the existing data capability using the trusted Identity Hub user ID. The browser sends only an action and record ID; it does not send a prompt, model, user ID or arbitrary context. The Worker constructs trusted prompts and treats stored idea content as untrusted data. AI output is displayed as text; it is not persisted automatically. Applying an improved description is a separate authenticated update request.

## Access and security

- Every `/api/ai/*` route is protected by the shared Turnstile gate and a fresh Identity Hub session check.
- AI requires a permanent account: the verified Hub profile must contain a string user ID and `isAnonymous === false`. Missing or ambiguous account state is denied. Guest identities and unauthenticated visitors cannot call the AI endpoints.
- The check is enforced in the Worker, not merely by hiding controls in the browser.
- AI routes use the trusted user ID for all database reads. A client-supplied user ID is never accepted.
- Model selection comes from the trusted Worker `AI_MODEL` variable; the default is `@cf/meta/llama-3.1-8b-instruct-fast`. Browser callers cannot select a model or supply system messages.
- Requests and outputs are bounded. Provider failures are normalized; raw provider errors are not returned.
- Idea content is sent to Cloudflare Workers AI for generation. Idea Garden does not log or persist prompts, responses or AI conversation history. Existing idea data remains in the application database under the existing ownership rules.

## Environments and operating limits

- The Idea Garden Preview deployment explicitly sets `AI_ENABLED=true` and binds the native Workers AI service.
- Production AI remains disabled; do not set `AI_ENABLED=true` for Production without a separate review and explicit rollout decision.
- This initial demonstration does not implement per-user rate limiting, usage accounting, aggregate spend controls or an operator kill switch. Turnstile and request-size limits are not cost controls. Keep the feature limited to the authenticated Development Preview while these controls are absent. Do not broadly enable or publish AI access until those controls are designed and implemented.
- Workers AI usage and account limits are subject to the Cloudflare account's current plan and pricing. Review current Cloudflare limits and pricing before enabling any additional environment.

## Verification

- Provider tests use a fake Workers AI binding; they do not call a live model.
- Capability tests use deterministic host-service fakes.
- Idea Garden Worker tests verify that anonymous, missing and unauthenticated sessions are denied before inference; they also verify that idea/collection reads carry the trusted user ID.
- Manual Preview verification should cover all three actions with a registered account, explicit application of an improvement, guest denial, unavailable-model handling and confirmation that no AI data is written to the database.
