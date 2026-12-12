# Idea Garden — progress

## Current state
Version 0.2.0 integrates the independently versioned `ai` capability through the shared `@creator-workspace/ai` client. The project is deployed in the PR Preview, which has the trusted Workers AI binding enabled; the status route reports availability without invoking inference. Production remains disabled and Idea Garden is not selected for the public portfolio.

The Preview browser flow was manually verified in a fresh browser profile: Turnstile-protected anonymous demo sign-in succeeded and the garden opened. An existing browser profile had a stale Supabase refresh session that failed; using a fresh profile resolved the issue without application or Supabase configuration changes. Two manual Preview prompts reached live inference and returned relevant content; the second response visibly ended mid-sentence. This prompted a concise-answer/completion prompt update and a higher output-token ceiling. The updated behavior still requires a repeat browser check.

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
- Study with AI panel using the independently versioned capability client, placed as a compact expandable tool below idea creation in the workspace sidebar.
- AI prompt guidance now favors concise plain-text responses and explicitly asks the model to finish sentences and list items; the output-token ceiling is 768.

## Verification boundaries
- Latest PR validation passed on commit `498d05e49bf381112dd6f8833bba8d742a2eb3be`, including workspace, backend, browser, release and required aggregate jobs.
- The deployed PR Preview build, deployment, MCP discovery and UI/project-manifest smoke checks passed.
- Preview AI status was verified by the deployed smoke test; that check does not invoke inference. Two manual inference requests were relevant, but one response was cut off. The prompt and token ceiling have since been adjusted; the updated Preview behavior remains to be manually verified.
- The Playwright isolation test mocks the Supabase HTTP boundary. It verifies app-level session scoping, UI CRUD and reload behavior deterministically; it does not claim to exercise the live Supabase service.
- Database isolation is covered separately by the synthetic two-user RLS test and policy review.
- Live CAPTCHA-protected sign-in is not automated by the current Playwright test. The fresh-profile browser verification above is a manual Preview check.

## Next
1. Re-run two controlled educational prompts in Preview and confirm responses are concise, complete and readable. The endpoint is public and has no authentication or rate limiting; keep the demo supervised.
2. After merge, verify immutable tags `capability/ai/v1.0.0` and `project/idea-garden/v0.2.0`.
3. Verify the main-branch validation and downstream Production workflow triggered by the Worker configuration change; confirm Production retains `AI_ENABLED=false`.
4. Keep Idea Garden off the public portfolio. Publishing it and enabling Production inference require separate review and decisions.
