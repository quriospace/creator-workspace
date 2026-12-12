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
- All six required validation jobs passed on code/workflow commit `09963e3be0e8c35d254edef03143916f666453fe` in run [#49041261009](https://github.com/quriospace/creator-workspace-kit/actions/runs/49041261009), including the AI response regressions, browser tests, workspace builds, backend checks and release checks.
- Preview run [#49041268471](https://github.com/quriospace/creator-workspace-kit/actions/runs/49041268471) built and deployed the prospective merge for that head. MCP discovery passed over Streamable HTTP and SSE, and the deployed UI smoke test passed.
- The PR adds two live AI inference checks for the fractions and Newton's-third-law prompts. However, GitHub runs `issue_comment` Preview workflows from the default branch; the current default-branch workflow does not yet contain this PR's new AI smoke step. It will become active only after the workflow change is merged. The current Preview run therefore did not invoke live AI inference.
- Until the new smoke step is active, live model behavior still needs manual verification in the deployed Preview. The exact reported prompts should be checked for empty pipe separators, repeated content and unsolicited code.
- Preview AI and MCP endpoints are unauthenticated and have no rate limiting. The planned live smoke uses only generic educational prompts and makes two model calls per explicit Preview request. Use synthetic, disposable, non-sensitive content only.
- The Playwright isolation test mocks the Supabase HTTP boundary. It verifies app-level session scoping, UI CRUD and reload behavior deterministically; it does not claim to exercise the live Supabase service.
- Database isolation is covered separately by the synthetic two-user RLS test and policy review.
- Live CAPTCHA-protected sign-in is not automated by the current Playwright test. The fresh-profile browser verification above is a manual Preview check.

## Next
1. Manually verify the fractions and Newton's-third-law prompts in the current Preview URL; confirm no pipe separators, repeated content or unsolicited code appears.
2. After merge, request `/preview` again so the default-branch workflow runs the two live AI inference checks added by this PR.
3. After merge, verify immutable tags `capability/ai/v1.0.0` and `project/idea-garden/v0.2.0`.
4. Verify the main-branch validation and downstream Production workflow triggered by the Worker configuration change; confirm Production retains `AI_ENABLED=false`.
5. Keep Idea Garden off the public portfolio. Publishing it and enabling Production inference require separate review and decisions.
