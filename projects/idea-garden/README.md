# Idea Garden

A small React + TypeScript + Vite app demonstrating per-visitor anonymous demo identity, Supabase persistence, row-level security and Cloudflare preview hosting.

## Try the preview

Each browser receives its own temporary Supabase identity through CAPTCHA-protected anonymous sign-in. Ideas are private to that identity and persist in that browser's session. There is no shared username or password.

Use invented ideas only. Anonymous identities cannot be recovered after browser data is cleared or the session is lost. Supabase does not automatically clean up anonymous users, so review cleanup and abuse controls before a public launch.

## Configuration

The Cloudflare branch preview uses the workspace Development Supabase project. GitHub Actions maps these repository variables to the public Vite build variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_APP_ID=idea-garden`
- `VITE_TURNSTILE_SITE_KEY`

The repository variables are named `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. Production builds use the separate `PRODUCTION_VITE_*` variables. The Turnstile sitekey is public. Its secret is configured only in Supabase Auth CAPTCHA settings. Never put service-role keys, the Turnstile secret, passwords or tokens in Git, Vite variables or chat.

For local development, copy `.env.example` to `.env.local` and use a dedicated development setup. Do not point local or preview builds at production data.

## Data and access

- Records use `app_records` with `app_id=idea-garden`.
- RLS checks the current Auth user ID, app ID and membership for every operation.
- Self-enrollment is limited to anonymous identities and apps explicitly enabled for demo access.
- The app registry enables demo access for Idea Garden only.
- Each visitor sees only their own records; this is not a shared collaboration board.

## Session-driven browser verification

Read `BROWSER_VERIFICATION.md` for the project-level verification contract. For this demo, a session should be able to:

1. Open the current app and inspect the empty state before changing the UI.
2. Add an invented idea through the form and verify that it appears in the list.
3. Edit or complete an idea and verify the visible state updates.
4. Reload the page and check the expected persistence for the current browser identity.
5. Check a narrow viewport and inspect console/network errors when changing the UI.
6. If a bug is reported, reproduce it through the UI, make a focused fix and repeat the same steps.

Use the connected Playwright MCP for interactive work when available. If it is unavailable, use another browser tool or a focused Playwright CLI script; say clearly if no browser interaction was possible. These checks can be performed without adding a permanent test file.

## Repeatable tests, data boundaries and release

- `tests/e2e/idea-garden-isolation.spec.ts` uses two independent Playwright browser contexts with separate Auth sessions. It verifies create/read privacy and persistence after reload. Supabase HTTP requests are mocked for deterministic UI testing.
- Database isolation is covered separately by the synthetic two-user SQL RLS test and policy review. The Playwright mock test does not claim to validate the live Supabase service.
- Live CAPTCHA-protected sign-in is not automated in this suite; that requires a dedicated test Auth/CAPTCHA environment rather than a CAPTCHA bypass in the public preview.
- Run the full GitHub Actions validation workflow on the final PR head.
- Release request `releases/requests/idea-garden-v0.1.0.json` requests an immutable version tag only. It does not add Idea Garden to the public portfolio. Public selection requires a separate, explicitly reviewed publish request.
