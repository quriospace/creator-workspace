# Supabase workspace backend

This directory contains the versioned database contract for the Creator Workspace Kit. Read `governance/BACKEND_STANDARD.md` and `governance/PLATFORM_CONTRACT.md` before connecting an app.

- `migrations/`: committed schema and policy history.
- `seeds/`: trusted-admin seed data for explicit sample apps.
- `tests/`: schema/security checks and manual isolation procedures.

## Development project status

The development Supabase project has the workspace schema and demo-access policies applied. The applied migrations are:

- `20261129150622_workspace_backend_v1`
- `20261129161621_workspace_demo_access_v1`
- `20261129161657_optimize_demo_membership_policy`
- `20261129161716_optimize_demo_membership_policy`
- `20261129161824_optimize_demo_membership_policy`

The `idea-garden` app registry entry is seeded with demo access enabled. Direct execution of the RLS auto-enable helper is revoked from client roles; the event trigger remains installed.

These changes apply to the development project only. Review migrations with a trusted adult before applying them to any other environment. Do not use production data in previews.

## Idea Garden demo configuration

The development preview is configured with:

- Supabase anonymous sign-in enabled.
- Supabase Auth CAPTCHA configured with Cloudflare Turnstile.
- Public Supabase URL, publishable key, app ID and Turnstile sitekey supplied as preview build variables.

The Turnstile secret belongs only in Supabase Auth CAPTCHA settings. Never commit it or put it in a browser variable.

Use `tests/demo_access_review.md` for final two-browser isolation verification. Two anonymous identities and memberships are present in development; one Garden record was present at the last audit, so create a separate test record in each browser and verify each can only see its own record before considering public release.

Anonymous identities cannot be recovered after browser data is cleared. Supabase does not automatically clean them up. Review abuse controls and a cleanup schedule before a public launch; use invented ideas only.

Only the Supabase URL, publishable key and Turnstile sitekey may appear in browser code. Never commit .env files, service-role/secret keys, passwords or management tokens.
