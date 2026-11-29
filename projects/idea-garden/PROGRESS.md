# Idea Garden — progress

## Current state
Sample app code added to the template PR; backend configuration pending.

## Current version
0.1.0

## Implemented in code
- React + TypeScript + Vite app shell.
- Idea create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence helpers.
- Anonymous demo sign-in gated on Supabase config and Turnstile token.
- Setup, loading, empty and error states.

## Remaining
- Trusted-adult review and application of pending demo-access/security SQL to development.
- Register Idea Garden with demo_enabled=true.
- Enable anonymous Auth and configure Supabase CAPTCHA with Cloudflare Turnstile.
- Set preview-only Supabase and Turnstile public variables.
- Run two-user isolation checks and Playwright against the real preview.

## Next step
Review pending SQL and approve Supabase Auth/CAPTCHA settings with a trusted adult before enabling public demo access.
