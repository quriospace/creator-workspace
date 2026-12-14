# Idea Garden — progress

## Current state

Version 0.2.0 adds a conversational learning experience through the independently versioned Learning Assistant domain capability. Learning Assistant depends on the provider-neutral AI Inference capability; Idea Garden consumes only the Learning Assistant client and does not select a provider or model.

The browser keeps the visible conversation in memory for the current session and sends only bounded recent-turn context. The server does not persist conversations or log prompt/response content. Production inference remains disabled and Idea Garden remains outside the public portfolio.

The shared Turnstile gate from merged PR #41 protects project and shared capability APIs by default. The AI routes therefore require a verified browser session; direct unauthenticated smoke requests are not valid verification. AI-specific rate limiting, usage accounting and aggregate cost controls remain outstanding before broad access.

## Implemented

- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence.
- Turnstile-protected anonymous sign-in with one temporary identity per browser session.
- Shared workspace data contract and RLS ownership/membership policies.
- Development schema migrations, RLS helper ACL hardening and event-trigger smoke test.
- Synthetic two-user RLS regression coverage and two-context Playwright isolation coverage.
- Full-width conversational learning chat with a scrollable thread, suggested prompts, follow-up context and new-chat reset.
- Explain, summarize, practice and tutor workflows with primary, middle, secondary and general learning levels.
- Trusted educational safety instructions and separate untrusted learner/context messages.
- Bounded request/input/context/output, response cleanup, duplicate removal, unrequested-code filtering, learner-facing validation and one bounded retry from the original prompt.
- No server-side conversation persistence and no prompt/response logging.

## Verification boundaries

- Required CI for review-fix commit `bcfeee5e800089c88a7112ecee8bd03329aabe26` passed in run [#49204465293](https://github.com/quriospace/creator-workspace-kit/actions/runs/49204465293). The earlier full baseline also passed in [#49143708096](https://github.com/quriospace/creator-workspace-kit/actions/runs/49143708096). CI capability tests use deterministic fake providers and do not make live model calls.
- Existing browser isolation tests mock the Supabase HTTP boundary and verify app-level session scoping, UI CRUD and reload behaviour; they do not claim to exercise live Supabase.
- Database isolation is covered separately by synthetic two-user RLS tests and policy review.
- Project-owner manual UI smoke testing covered: a normal explanation, a contextual follow-up, three-question practice generation with a separate answer key, and new-chat reset. The owner confirmed the old transcript cleared and the new topic did not carry prior context. The observed responses were complete and readable.
- A mild educational safety scenario was also manually exercised. The response was supportive, non-judgmental, avoided harmful instructions/details and advised immediate help if there were immediate danger. It invited the student to elaborate despite the prompt saying they did not want to explain details; this was recorded as a non-blocking response-quality observation. No implementation change was made for this single sample.
- The manual UI results were obtained through the available Preview experience; this verification record does not claim that the Preview was rebuilt from the review-fix commit `bcfeee5`. The current review-fix head has passed CI, but a fresh deployment of that exact head was not verified in this session.
- Unavailable/error-state UI behaviour was not manually induced because there is no established safe failure-simulation control. Automated fake-provider tests cover provider failure, retry and response-validation paths; the live UI error state remains unverified.
- No live AI smoke test is wired to bypass the shared Turnstile gate. Automated tests use deterministic fake providers and do not call Cloudflare or a live model.

## Latest safety-policy refinement

- PR #44 follow-up explicitly prohibits granular descriptions of suicidal ideation, attempts, injuries or victims even when non-graphic, and prohibits romanticising self-harm or presenting harmful feelings as permanent or immutable. Regression assertions cover both additions. This is an instruction-and-test-only refinement; no architecture or runtime changes.

## Next

1. Before merge, optionally deploy the exact review-fix head to Preview and repeat the short UI smoke test if exact-head deployment verification is required.
2. Add and test per-session/IP rate limits, usage accounting, aggregate cost controls and a kill switch before broad access.
3. Keep Idea Garden unpublished and Production AI disabled; publication and Production enablement require separate review.
