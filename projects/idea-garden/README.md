# Idea Garden

A sample workspace app demonstrating React + TypeScript + Vite, Cloudflare branch previews, Playwright, Supabase Auth anonymous demo identities, app membership and user-isolated PostgreSQL records.

## Try it

Each visitor will receive a separate temporary Supabase identity. There is no shared username or password. Ideas are private to that identity and persist while its browser session remains available.

The branch preview is connected to the workspace development Supabase project, but anonymous sign-in remains unavailable until the workspace owner enables it in Supabase Auth and configures CAPTCHA with Cloudflare Turnstile. Until then, the app shows a disabled demo-login state.

## Configure

Copy `.env.example` to `.env.local`. The branch preview already has these public values configured:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_APP_ID=idea-garden`

After creating the Turnstile widget and configuring Supabase Auth CAPTCHA, add `VITE_TURNSTILE_SITE_KEY` to the Cloudflare Preview environment. The matching Turnstile secret belongs only in Supabase Auth CAPTCHA settings. Never put it in Git, Vite variables or chat.

## Data and safety

- Records use `app_records` with `app_id=idea-garden`.
- RLS checks authenticated user ID and app membership on every operation.
- Demo membership can be self-created only by an anonymous identity and only when the app registry explicitly enables `demo_enabled`.
- Each visitor's records are isolated; this is not a shared collaboration board.
- Anonymous identities cannot be recovered after clearing browser data or losing the session. Use made-up ideas only.
- Supabase does not automatically clean up anonymous users; review cleanup before public rollout.

## Current setup state

The development database has the demo-access migration applied and the `idea-garden` app registry entry enabled. The RLS helper ACL is hardened, the membership lookup index exists, and synthetic two-user isolation checks pass. The Cloudflare branch preview has the public Supabase URL, publishable key and app ID configured. Anonymous Auth and Supabase CAPTCHA are still disabled/not configured, so public demo sign-ins remain blocked.
