# Idea Garden — progress

## Current state
Version 0.2.0 integrates the independently versioned `ai` capability through the shared `@creator-workspace/ai` client. The project is deployed in the PR Preview, which has the trusted Workers AI binding enabled; the status route reports availability without invoking inference. The demo is a full-width multi-turn chat with a browser-memory transcript and bounded recent-turn context; conversations are not persisted. Production remains disabled and Idea Garden is not selected for the public portfolio.

The Preview browser flow was manually verified in a fresh browser profile: Turnstile-protected anonymous demo sign-in succeeded and the garden opened. Earlier inference checks returned relevant content, but one response was truncated and a later response exposed repeated prompt instructions. The earlier adjacent-example filter did not cover empty pipe fields or repeated fenced code/output sections. The response pipeline now normalizes pipe-delimited output, removes duplicate fenced sections and unsolicited code, preserves useful prose output, and rejects malformed residual output. Regression coverage mirrors the reported fractions and Newton's-third-law responses; live Preview verification is still required.

## Version
0.2.0 — release requested; the immutable tag is created only after the request reaches `main`.

## Implemented
- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence.
- Turnstile-protected anonymous sign-in with one temporary identity per browser session.
- Loading, empty, setup and error states.
- Shared workspace data contract and RLS ownership/membership policies.
- Development schema migrations, RLS helper ACL hardening and event-trigger smoke test.
- Synthetic two-user RLS regression test passed.
- Playwright coverage using two independent browser contexts and isolated Auth sessions. The test creates one idea per context, verifies cross-context invisibility, reloads both contexts and verifies persistence.
- Full-width AI chat using the independently versioned capability client, with a visible scrollable message thread, follow-up context, suggested prompts and a new-chat action.
- Chat messages remain in browser memory for the current session. Only the most recent transcript content fitting the 4,000-character context limit is sent with each follow-up; the server does not persist conversations.
- AI tutor prompt requires concise natural paragraphs and disallows pipe-delimited fields, empty segments, repeated explanations and unrequested code. The capability normalizes empty pipe fields, deduplicates repeated fenced sections/paragraphs, strips unsolicited code while preserving prose output, and rejects malformed residual output.
- Idea statistics appear below the AI chat so the conversation is the primary feature.
- Root `tsx` development dependency pinned to the previously declared baseline version after Preview dependency installation attempted to fetch an unavailable newer release.

## Verification boundaries
- Full PR validation passed on commit `03f2000072022ef5027cd25bd9c5c8ebb8c7b`, including workspace, backend, browser, release and required aggregate jobs.
- The deployed PR Preview build, deployment, MCP discovery and UI/project-manifest smoke checks passed on an earlier revision.
- Latest Preview request [run #49033925163](https://github.com/quriospace/creator-workspace-kit/actions/runs/49033925163) failed during `npm install`: the unpinned `tsx` range resolved to `4.23.16`, whose tarball returned registry HTTP 404. No Preview build, deployment or smoke test ran. The root `tsx` dependency is now pinned to `4.20.6`; retry Preview after the new revision passes validation.
- Preview AI status was verified by the deployed smoke test; that check does not invoke inference. Live inference must be rechecked against this prompt/output-handling revision.
- The Playwright isolation test mocks the Supabase HTTP boundary. It verifies app-level session scoping, UI CRUD and reload behavior deterministically; it does not claim to exercise the live Supabase service.
- Database isolation is covered separately by the synthetic two-user RLS test and policy review.
- Live CAPTCHA-protected sign-in is not automated by the current Playwright test. The fresh-profile browser verification above is a manual Preview check.


- Validation note: run #49040362593 exposed that the generalized pipe normalizer had dropped the existing `Example:` payload identity. The identity comparison was restored, and the regression fixture now also covers the unusual closing-fence label. The final code-intent check uses explicit programming intent rather than broad keyword matches. All six required validation jobs passed on the resulting code in run #49040656017, including AI safeguard tests, browser tests and workspace build validation.

## Next
1. Retry the explicit Preview workflow; confirm build, deploy, MCP discovery and UI smoke checks complete.
2. Test the exact reported fractions output (empty pipe fields) and Newton's-third-law output (repeated fenced Python/output sections), then test two contextual follow-ups and a new-chat reset. Confirm the UI shows natural paragraphs, no empty separators, duplicate sections, unsolicited code, prompt instructions or internal annotations.
3. After merge, verify immutable tags `capability/ai/v1.0.0` and `project/idea-garden/v0.2.0`.
4. Verify the main-branch validation and downstream Production workflow triggered by the Worker configuration change; confirm Production retains `AI_ENABLED=false`.
5. Keep Idea Garden off the public portfolio. Publishing it and enabling Production inference require separate review and decisions.
