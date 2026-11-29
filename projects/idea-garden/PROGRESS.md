# Idea Garden — progress

## Current state
The sample app and development database schema are implemented. The app is registered with demo access enabled in the development database. The Cloudflare branch preview is connected to the development backend, while public anonymous sign-in remains gated pending CAPTCHA/Auth configuration.

## Current version
0.1.0

## Implemented in code
- React + TypeScript + Vite app shell and project capability declaration.
- Idea create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence helpers.
- Anonymous demo sign-in gated on a CAPTCHA token.
- Setup, loading, empty and error states.
- Playwright checks for preview rendering and no shared login.

## Implemented in development
- Workspace schema migration applied.
- Demo access migration applied; app registry entry enabled.
- RLS helper direct execution revoked for anon, authenticated and service_role.
- Membership lookup index created.
- Event-trigger smoke test passed.
- Synthetic two-user RLS test passed: each visitor sees only their own records, cannot update another visitor's record, and cannot self-enroll in a non-demo app.
- Supabase security advisor returns no findings.
- Cloudflare preview build succeeded with the sample project and backend validation; a rebuild is queued after adding the preview-only Supabase public settings and updating the CAPTCHA-gated login state.

## Remaining
- Enable anonymous Auth and configure Supabase CAPTCHA with Cloudflare Turnstile.
- Add the Turnstile site key to the Cloudflare Preview environment after Auth CAPTCHA is configured.
- Run fresh GitHub Actions CI and verify full browser sign-in/CRUD with two real temporary demo identities.
- Add a version tag and portfolio release entry after the PR is reviewed and merged.

## Next step
Complete CAPTCHA/Auth settings and then verify the public demo end-to-end before release.
