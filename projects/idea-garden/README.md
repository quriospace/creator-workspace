# Idea Garden

A sample workspace app demonstrating React + TypeScript + Vite, Cloudflare branch previews, Playwright, Supabase Auth anonymous demo identities, app membership and user-isolated PostgreSQL records.

## Try it

Each visitor receives a separate temporary Supabase identity. There is no shared username or password. Ideas are private to that identity and persist while its browser session remains available.

Anonymous sign-in stays disabled until the workspace owner enables it in Supabase Auth and configures CAPTCHA with Cloudflare Turnstile. The preview intentionally shows a setup notice until the preview environment and Auth settings are ready.

## Configure

Copy `.env.example` to `.env.local`. Configure these public values in the Cloudflare Preview environment:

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

The development database has the demo-access migration applied and the `idea-garden` app registry entry enabled. The RLS helper ACL is hardened and the membership lookup index exists. Anonymous Auth and Supabase CAPTCHA are still disabled/not configured, so the sample does not yet accept public demo sign-ins.
