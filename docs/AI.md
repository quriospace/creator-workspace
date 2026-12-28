# Application AI

## Package boundaries

The package-based runtime remains AI-agnostic.

- `@creator-workspace/provider-cloudflare-ai` adapts the native Cloudflare Workers AI binding. It owns the model identifier, provider request mapping, response-shape normalization and provider error isolation.
- `@creator-workspace/capability-ai` exposes the provider-neutral internal `ai.status()` and `ai.generate({ messages, options })` services. It validates role-based messages and bounded generation options. It has no public HTTP routes.
- Applications own domain prompts, domain data selection, user-facing workflows and explicit persistence decisions. They call the AI capability from server-side handlers and must not let browsers choose the model or trusted system instructions.
- The platform runtime only composes declared capabilities and host services; it contains no AI-specific behavior.

The maintained inference adapter uses Native Workers AI role-based messages and does not add an AI SDK dependency.

## Shared response contract

Provider adapters normalize supported provider response formats into one result: non-empty plain text, with optional finish reason and usage metadata. The Cloudflare adapter accepts native `response` text, plain string results, `output_text`, text content parts and OpenAI-compatible chat completion choices. Unknown or empty response shapes fail with a provider-contract error; adapters never return raw provider payloads to applications.

The provider-neutral capability owns the only output-size check. It derives the character safety bound from the request's output-token budget (32 characters per requested token, with the capability's existing 768-token maximum), rather than imposing a separate fixed 8,000-character ceiling in both the provider and capability. The provider adapter does not independently reject otherwise valid text based on character count. Applications still validate their own domain-specific output requirements.

This boundary is shared by every application that composes `capability-ai`; application routes must not duplicate generic provider response parsing or generic output-size checks.

## Idea Garden demonstration

Idea Garden offers an AI-led way to start and develop a garden:

1. **Discover topics** — an explicit action asks AI for six varied topic suggestions. No generation happens automatically on page load.
2. **Build this garden** — choosing a topic asks AI for a collection name and five distinct starter ideas. The Worker validates the structured response and saves the collection and ideas under the signed-in user's ID. If any insert fails, it attempts to remove all rows created by that operation so a partial starter garden is not left behind.
3. **Improve an idea** — generate a clearer, more actionable description while preserving the original until the user explicitly applies the suggestion.
4. **Explore an idea** — propose three practical directions, experiments or questions.
5. **Summarize a collection** — identify themes, connections and promising next steps from up to the 20 most recently created ideas in that collection.

Collections can be renamed or deleted through owner-scoped Worker routes. Deleting a collection uses the schema's foreign-key cascade to delete its ideas and associated idea-tag links; the UI warns about the number of affected ideas and requires confirmation.

The browser sends only the selected topic fields or an action and record ID; it does not send prompts, model names, user IDs or system instructions. Topic discovery deliberately uses the same plain-text generation path as the working idea and collection actions: the model returns six title-and-description lines, and the Worker parses and validates them in one call. It does not require model-generated JSON or a second format-repair generation. The Worker normalizes and filters usable entries, returns six distinct topics, and enforces 20–120 character descriptions. The topic-build endpoint accepts descriptions up to 180 characters and continues to validate its structured starter-garden response server-side. Transient retryable provider failures receive one short retry across all AI generation actions. Generated content is never logged. Generated starter ideas are saved only after the user explicitly chooses a topic and presses **Build this garden**. The existing manual collection and idea forms remain available to guest identities; AI controls and endpoints remain restricted to registered accounts. The Worker uses the trusted Identity Hub user ID for every insert and read.

## Access and security

- Every `/api/ai/*` route is protected by the shared Turnstile gate and a fresh Identity Hub session check.
- AI requires a permanent account: the verified Hub profile must contain a string user ID and `isAnonymous === false`. Missing or ambiguous account state is denied. Guest identities and unauthenticated visitors cannot call the AI endpoints.
- The check is enforced in the Worker, not merely by hiding controls in the browser.
- AI routes use the trusted user ID for all database reads. A client-supplied user ID is never accepted.
- Model selection comes from the trusted Worker `AI_MODEL` variable; the default is `@cf/meta/llama-3.1-8b-instruct-fast`. Browser callers cannot select a model or supply system messages.
- Requests and outputs are bounded. Provider failures are normalized; raw provider errors are not returned.
- Idea content is sent to Cloudflare Workers AI for generation. Idea Garden does not log or persist prompts, responses or AI conversation history. Existing idea data remains in the application database under the existing ownership rules.

## Environments and operating limits

- The Idea Garden Preview Wrangler profile sets `AI_ENABLED=true` and binds the native Workers AI service. This applies to local and GitHub-driven Preview deployments.
- The Production Wrangler profile sets `AI_ENABLED=false`. Production AI remains disabled; do not change it to `true` without a separate review and explicit rollout decision.
- `AI_ENABLED` is owned by the Wrangler profile rather than the deploy command's environment. This prevents a local `.env` default or a GitHub Environment variable from silently overriding the Preview/Production policy.
- This initial demonstration does not implement per-user rate limiting, usage accounting, aggregate spend controls or an operator kill switch. Turnstile and request-size limits are not cost controls. Keep the feature limited to the authenticated Development Preview while these controls are absent. Do not broadly enable or publish AI access until those controls are designed and implemented.
- Workers AI usage and account limits are subject to the Cloudflare account's current plan and pricing. Review current Cloudflare limits and pricing before enabling any additional environment.

## Provider diagnostics

When Workers AI returns a value that cannot be normalized, the provider emits a content-free warning with the returned value type, a short list of object keys, and the candidate text field's type and length/empty state. It never logs the generated text, prompts, or arbitrary response-field values. Inference exceptions are logged separately with safe error metadata.

## Idea Garden workspace layout

The AI Studio is placed immediately after the identity panel so registered users can discover topics without scrolling past the garden. The workspace below uses two columns on desktop for collection/idea entry and the garden, then stacks at tablet and mobile widths. Topic suggestions use a three-column desktop grid that collapses responsively. Guest manual entry remains available; the AI Studio remains restricted to registered accounts.

## Verification

- Provider tests use a fake Workers AI binding; they do not call a live model.
- Capability tests use deterministic host-service fakes.
- Idea Garden Worker tests verify that anonymous, missing and unauthenticated sessions are denied before inference; they also verify that idea/collection reads and generated collection/idea inserts carry the trusted user ID, that collection rename/delete operations are user-scoped, and that a failed multi-row starter-garden save is rolled back.
- Manual Preview verification remains required: run Discover topics repeatedly from the first click, choose a topic and verify its collection and five ideas, exercise the existing idea and collection AI actions, confirm guest manual entry and guest AI denial, and confirm Production remains disabled.
