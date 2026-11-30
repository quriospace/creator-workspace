# Workspace Backend Standard v1

Supabase is the standard shared backend for projects that need identity or persistent data. It is available by default through the React/Vite starter helpers, but projects do not need to configure or use it unless their requirements call for it.

## Reusable client and data helpers

- `starter/react-vite/src/lib/supabase.ts` creates the Supabase client from the public project URL and publishable key.
- `starter/react-vite/src/lib/workspace-data.ts` provides typed helpers for anonymous demo sign-in, app membership and app-scoped records.
- Project initialization copies both files into each new React/Vite project. The starter package includes `@supabase/supabase-js`, so the helpers are ready for use and type-checking.
- The default starter UI does not import the helpers. Projects without a backend do not need Supabase environment variables or a configured Supabase project.
- Helpers are copy-forward snapshots. Update the starter first, then copy reviewed changes into existing projects; do not create runtime imports from one project into another.

## Provider responsibilities
- GitHub is the source of truth for code, SQL migrations, configuration and release history.
- Cloudflare Workers Static Assets and Workers Builds provide hosting and branch previews.
- Supabase provides one shared backend per creator workspace: Auth, PostgreSQL, RLS and later Edge Functions.
- Each independent creator/workspace owns its own Supabase project. Never point unrelated template users at one shared database.

## Environment model
1. Use a development Supabase project for development and synthetic test data.
2. Create a separate production project before apps handle real user data. Check current free limits and cost before provisioning.
3. Apply reviewed, committed migrations to development first. Do not create database branches for routine previews without checking cost.
4. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and the project's stable `VITE_SUPABASE_APP_ID` in Cloudflare build environments only when that project uses Supabase.
5. Never place service-role/secret keys, passwords, tokens or real user records in Git, browser code, PR previews or chat.

## Identity and data model
- Supabase Auth owns credentials, password hashes, sessions, email verification and recovery. Never create a password table.
- `profiles` stores non-secret profile fields keyed by Auth user UUID.
- `workspace_apps` is the allowlisted app registry. Demo access is off by default.
- `workspace_admins` identifies workspace administrators.
- `app_memberships` grants a user access to an app.
- `app_records` stores JSON records with both `app_id` and `owner_id`.
- RLS is the authorization boundary. Hiding UI controls is not authorization.

## Authentication patterns
- Projects that do not need accounts use no authentication.
- Permanent user accounts use Supabase Auth; public registration is not enabled by default.
- Anonymous demo identity is a separate, temporary pattern for a designated demo app only.
- Never use a shared public username/password. Never store passwords in project tables.
- Anonymous users use the Postgres `authenticated` role. RLS must use explicit ownership and app membership checks; use the `is_anonymous` JWT claim where policy intent distinguishes temporary users.
- Public anonymous sign-in requires CAPTCHA protection (Cloudflare Turnstile is the workspace default). The secret belongs only in Supabase Auth settings. The public site key may be a Vite variable.
- Anonymous identities cannot be recovered after the browser session is lost. Supabase does not automatically clean them up; document and review a cleanup process before public rollout.

## Preview and production
- Cloudflare branch previews use the development project and synthetic test identities only.
- Production apps use a separate Supabase project before real user data is stored.
- Do not copy production data into development.
- Configure narrow Auth redirect URLs for intended origins. Preview URLs are public unless access protection is configured.

## Validation and release
- Run backend contract checks when Supabase migrations, policies, helper files or backend configuration change; see [Testing boundaries](TESTING.md).
- Run the event-trigger smoke test and synthetic two-user RLS test against the development database when their related SQL changes. These are manual database tests, not CI tests.
- Run Supabase security and performance advisors after schema changes.
- Distinguish repository validation, mocked browser coverage and live database verification.
