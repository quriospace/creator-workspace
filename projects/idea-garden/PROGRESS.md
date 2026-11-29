# Idea Garden — progress

## Current state
The sample app and its development database schema are implemented. The app is registered with demo access enabled in the development database. Public anonymous sign-in remains intentionally disabled pending CAPTCHA/Auth configuration.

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
- Synthetic two-user RLS test passed: each visitor sees only their own records and cannot update another visitor's record.
- Supabase security advisor returns no findings.

## Remaining
- Enable anonymous Auth and configure Supabase CAPTCHA with Cloudflare Turnstile.
- Add preview-only Supabase and Turnstile public variables after CAPTCHA is configured.
- Run fresh CI and a successful Cloudflare preview build.
- Verify full browser sign-in and CRUD against two real temporary demo identities.
- Add a version tag and portfolio release entry after the PR is reviewed and merged.

## Next step
Complete CAPTCHA/Auth settings and then verify the public demo end-to-end before release.
