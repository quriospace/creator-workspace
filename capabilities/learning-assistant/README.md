# Learning Assistant capability

Learning Assistant is a domain capability for educational workflows. It depends on the technical `ai-inference` capability and does not select providers, models or credentials.

## Client API

Projects consume `@creator-workspace/learning-assistant`:

- `learningAssistant.status()` checks whether the configured inference service is available without generating a response.
- `learningAssistant.generate({ task, input, level?, context? })` supports `explain`, `summarize`, `practice` and `tutor` workflows.

The client calls the capability routes under `/api/capabilities/learning-assistant/*`. Shared Turnstile protection from PR #41 applies to capability APIs by default. The browser must have a verified UI session before it can call these routes.

## Domain responsibilities

This capability owns learning tasks and level guidance, age-appropriate behaviour, educational safety policies, trusted instruction composition, input validation, response cleanup and learner-facing output checks. It retries one unusable draft from the original trusted messages; it never feeds malformed output back into the model.

Learner messages and prior conversation are sent as untrusted user content, separate from trusted system instructions. The browser may keep a short transcript in memory, but this capability does not persist conversations or log prompts and responses. Projects should send only recent, relevant context and avoid personal or sensitive information.

## Safety and operational limits

- Supports primary, middle, secondary and general learning levels.
- Bounds request body, input, context and generated output.
- Rejects known internal planning scaffolding, obvious truncation and unrequested code.
- These checks are defense-in-depth, not a guarantee that model output is correct or safe.
- Turnstile verifies a browser session; it is not user identity, authorization or rate limiting.
- Per-session/IP rate limits, usage accounting and aggregate cost controls remain required before broad access.
- Production inference remains disabled unless separately configured and approved.

Subject-specific variation should initially use trusted instruction/context variants. Do not add subject-specific capabilities without a distinct reusable workflow.
