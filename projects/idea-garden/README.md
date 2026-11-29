# Idea Garden

A sample workspace app demonstrating React + TypeScript + Vite, Cloudflare preview hosting, Playwright, Supabase anonymous demo identity, app membership and user-isolated PostgreSQL records.

## Try it
The app offers one-click demo identity. Each visitor gets a separate temporary Supabase user; there is no shared username or password. Ideas are private to that identity and persist while its browser session remains available.

Anonymous sign-in is unavailable until the workspace owner enables it in Supabase Auth, configures Supabase CAPTCHA with Cloudflare Turnstile and supplies the public Turnstile site key. This prevents an unprotected anonymous-signup endpoint.

## Configure
Copy `.env.example` to `.env.local` locally. Configure in the Cloudflare Preview environment:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_APP_ID=idea-garden`
- `VITE_TURNSTILE_SITE_KEY`

The matching Turnstile secret belongs only in Supabase Auth CAPTCHA settings. Never put it in Git, Vite variables or chat.

## Data and safety
- Records use `app_records` with `app_id=idea-garden`.
- RLS checks authenticated user ID and app membership on every operation.
- Demo membership can be self-created only by an anonymous identity and only when the app registry explicitly enables `demo_enabled`.
- Each visitor's records are isolated; this is not a shared collaboration board.
- Anonymous identities cannot be recovered after clearing browser data or losing the session. Use made-up ideas only.
- Supabase does not automatically clean up anonymous users; review cleanup before public rollout.

## Current setup state
App code and pending SQL/seed scripts are in this PR. The development database has not received the demo-access migration, and anonymous Auth/CAPTCHA have not been enabled. The app therefore shows a setup notice until approved and configured.
