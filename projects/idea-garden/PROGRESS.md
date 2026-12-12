# Idea Garden — progress

## Current state
Version 0.2.0 integrates the independently versioned `ai` capability through the shared `@creator-workspace/ai` client. The project is deployed in the PR Preview, which has the trusted Workers AI binding enabled; the status route reports availability without invoking inference. Production remains disabled and Idea Garden is not selected for the public portfolio.

The Preview browser flow was manually verified in a fresh browser profile: Turnstile-protected anonymous demo sign-in succeeded and the garden opened. This task branch adds a shared Worker Turnstile gate for project pages, project APIs and shared capability APIs; project-specific auth feature flags remain independent. The gate is not deployed to the existing Preview yet. Live AI inference has not yet been manually verified.

## Version
0.2.0 — release requested; the immutable tag is created only after the request reaches `main`.

## Implemented
- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence.
- Turnstile-protected anonymous sign-in with one temporary identity per browser session.
- Shared platform Turnstile protection for the project UI and API, with project opt-out.
- Explicit anonymous-login opt-in; email/password and OAuth login helpers remain disabled unless the project enables login.
- Loading, empty, setup and error states.
- Shared workspace data contract and RLS ownership/membership policies.
- Development schema migrations, RLS helper ACL hardening and event-trigger smoke test.
- Synthetic two-user RLS regression test passed.
- Playwright coverage using two independent browser contexts and isolated Auth sessions. The test creates one idea per context, verifies cross-context invisibility, reloads both contexts and verifies persistence.
- Study with AI panel using the independently versioned capability client.

## Verification boundaries
- The parent AI PR validation passed on commit `498d05e49bf381112dd6f8833bba8d742a2eb3be`, including workspace, backend, browser, release and required aggregate jobs. This security task commit still requires its own GitHub Actions validation.
- The parent PR Preview build, deployment, MCP discovery and UI/project-manifest smoke checks passed before the shared Turnstile gate was added. The new gate requires the Development secrets and trusted Preview workflow/config changes before its deployed behavior can be verified.
- Preview AI status was verified by the deployed smoke test; that check does not invoke inference. Manual live inference remains unverified.
- The Playwright isolation test mocks the Supabase HTTP boundary. It verifies app-level session scoping, UI CRUD and reload behavior deterministically; it does not claim to exercise the live Supabase service.
- Database isolation is covered separately by the synthetic two-user RLS test and policy review.
- Live CAPTCHA-protected sign-in is not automated by the current Playwright test. The fresh-profile browser verification above is a manual Preview check.
- The shared Worker gate requires the Development Turnstile sitekey, Siteverify secret and a high-entropy session-signing secret (at least 32 characters); the Preview workflow reads the latter two from repository Actions secrets. MCP remains separately unauthenticated pending OAuth.

## Next
1. Configure the Development Turnstile secret and 32+ character session-signing secret in GitHub Actions, then verify the sitekey allows the Preview hostname.
2. After the trusted workflow/config changes reach the default branch, deploy Preview and verify the challenge, project API gate and project UI smoke test.
3. After merge, verify immutable tags `capability/ai/v1.0.0`, `capability/supabase-data/v1.1.0` and `project/idea-garden/v0.2.0`.
4. Configure Production Turnstile secrets before deploying the Worker gate. Keep Idea Garden off the public portfolio; MCP OAuth and any Production AI enablement require separate review.
