# Supabase workspace backend

This directory contains the versioned database contract for the Creator Workspace Kit. Read `governance/BACKEND_STANDARD.md` and `governance/PLATFORM_CONTRACT.md` before connecting an app.

- `migrations/`: applied/base schema history.
- `pending/`: reviewed SQL proposals not yet applied or promoted to migration history.
- `seeds/`: trusted-admin seed data for explicit sample apps.
- `tests/`: schema/security smoke tests and manual isolation checklists.

## Existing development project
The base workspace schema has been applied to development. The demo-access/security proposal in `pending/workspace_demo_access_v1.sql` is not applied. It adds opt-in anonymous demo membership, revokes direct execution of the RLS auto-enable SECURITY DEFINER helper, and adds the membership user index.

Do not apply pending SQL until reviewed by a trusted adult. After approval, promote it to a timestamped migration using the Supabase CLI migration workflow, apply it to development, then run tests and advisors.

## Idea Garden demo setup
1. Apply the reviewed pending migration to development.
2. Run `seeds/idea_garden.sql` as a trusted project administrator.
3. Enable anonymous sign-ins in Supabase Auth.
4. Configure Supabase Auth CAPTCHA using Cloudflare Turnstile; keep the secret only in Supabase Auth settings.
5. Set preview-only Supabase URL, publishable key, app ID and Turnstile site key in Cloudflare.
6. Verify with two separate browser contexts using `tests/demo_access_review.md` before public access.

Anonymous identities cannot be recovered after browser data is cleared. Supabase does not automatically clean them up. Review a cleanup schedule with the workspace owner; never put real personal data in the demo.

Only Supabase URL and publishable key may appear in browser code. Never commit .env files, service-role/secret keys, passwords or management tokens.
