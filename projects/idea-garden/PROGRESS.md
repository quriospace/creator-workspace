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

- The latest full required validation before this review-fix iteration passed in run [#49143708096](https://github.com/quriospace/creator-workspace-kit/actions/runs/49143708096), including both capability test suites, workspace validation, independent Idea Garden build, Preview Worker build, browser tests, backend checks and release validation. The review fixes are awaiting their own CI run. Tests used fake providers; no live model inference or Cloudflare deployment occurred.
- Existing browser isolation tests mock the Supabase HTTP boundary and verify app-level session scoping, UI CRUD and reload behaviour; they do not claim to exercise live Supabase.
- Database isolation is covered separately by synthetic two-user RLS tests and policy review.
- Turnstile-protected anonymous sign-in was manually verified in Preview before this migration. Verify the AI chat again after the new Preview build.
- Live model output has not yet been verified through the migrated Learning Assistant route. Use the Idea Garden UI after completing Turnstile; do not call the protected endpoint directly without a verified session.
- No live AI smoke test is wired to bypass the shared Turnstile gate. Automated tests use deterministic fake providers and do not call Cloudflare or a live model.

## Next

1. Manually verify status, a normal explanation, a follow-up, practice output and unavailable/error behaviour through the Turnstile-protected Idea Garden Preview UI after an explicitly requested deployment.
2. Add and test per-session/IP rate limits, usage accounting, aggregate cost controls and a kill switch before broad Preview access.
3. Keep Idea Garden unpublished and Production AI disabled; publication and Production enablement require separate review.
