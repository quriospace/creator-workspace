# Browser identity capability

## Decision

The package-based applications use Supabase Auth for visitor identity. Cloudflare Turnstile remains a separate anti-abuse control. The browser capability receives an application-owned Supabase client; it does not create the client, read configuration, or access a database.

## First implementation

- Add `@creator-workspace/capability-identity` as a reusable browser-side package.
- Restore the Supabase session on page load and subscribe to Auth state changes.
- Require a fresh Cloudflare Turnstile token for anonymous sign-in. The token is passed to Supabase Auth as `options.captchaToken`; Supabase verifies it using the CAPTCHA provider configured in the Supabase project.
- Keep public Supabase URL, publishable key and Turnstile site key in the browser build. Never expose the CAPTCHA secret or Supabase service-role key.
- Provide an opt-in account-upgrade helper using Supabase Auth `updateUser`, and verify that the Auth user ID remains unchanged. Keep account upgrade disabled until an application explicitly enables it.
- Keep database tables, data APIs, memberships, RLS and database-provider integration out of this change.

## Security boundaries

- The Worker Turnstile session and Supabase Auth CAPTCHA token are separate checks. Do not reuse the Worker gate's token as the Supabase CAPTCHA token.
- Supabase Auth owns identity and session persistence. A browser user ID is not proof of authorization.
- Later database integration must enforce application and owner authorization server-side with RLS. It must not trust client-supplied owner IDs.
- Anonymous-user cleanup, abuse controls and account-recovery UX must be decided before broad public access.

## Preview configuration

The Preview build consumes Development-only public variables:
- `DEVELOPMENT_VITE_SUPABASE_URL`
- `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`
- `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`

The Supabase project's Auth CAPTCHA settings must have Cloudflare Turnstile enabled with the matching Development secret. The CAPTCHA secret remains configured in Supabase and is never passed to the Worker or browser build. Production configuration is intentionally not changed by this PR.
