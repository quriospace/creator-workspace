# Workspace Backend Standard v1

Supabase is the standard shared backend for projects that need identity or persistent data. It is available through the React/Vite starter helpers, but projects do not need to configure or use it unless requirements call for it.

## Reusable client and data helpers

- `starter/react-vite/src/lib/supabase.ts` creates the Supabase client from the public project URL and publishable key.
- `starter/react-vite/src/lib/workspace-data.ts` provides typed helpers for anonymous demo sign-in, app membership and app-scoped records.
- Project initialization copies both files into each new React/Vite project.
- The default starter UI does not import the helpers. Projects without a backend can omit Supabase environment values.
- Helpers are copy-forward snapshots. Update the starter first, then copy reviewed changes into existing projects.

The repository and hosting responsibilities are defined in the [platform contract](PLATFORM_CONTRACT.md). This guide covers Supabase-specific rules.

## Environment model

1. Use a Development Supabase project for development and synthetic Preview data.
2. Create a separate Production project before apps handle real user data. Check plan limits and cost before provisioning.
3. Store Production `PRODUCTION_VITE_SUPABASE_URL`, `PRODUCTION_VITE_SUPABASE_PUBLISHABLE_KEY` and optional `PRODUCTION_VITE_TURNSTILE_SITE_KEY` as repository-level GitHub Actions variables. The credential-free Production build maps these values to the corresponding `VITE_*` build variables without accessing the Production Environment.
4. Store Development `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and optional `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` as repository-level GitHub Actions variables. The workflow maps these to the normal `VITE_*` names at build time; separate names prevent Preview builds from falling back to Production configuration.
5. The build scripts inject each project's stable `VITE_SUPABASE_APP_ID` from `project.json`; do not configure it in GitHub or Cloudflare.
6. These Vite variables are embedded in browser assets. Never expose service-role/secret keys, database passwords or Turnstile secret keys.
7. Local development uses the project's ignored `.env.local` file.
8. Do not create database branches for routine previews without checking cost.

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
- Anonymous users use the Postgres `authenticated` role. RLS must use explicit ownership and app membership checks.
- Public anonymous sign-in requires CAPTCHA protection. The secret belongs only in Supabase Auth settings; the public site key may be a Vite variable.
- Anonymous identities cannot be recovered after the browser session is lost. Supabase does not automatically clean them up; review a cleanup process before public rollout.

## Preview and production

- Cloudflare branch Previews use the Development project and synthetic test identities only.
- Production apps use a separate Supabase project before real user data is stored.
- Do not copy production data into Development.
- Configure narrow Auth redirect URLs for intended origins. Preview URLs are public unless access protection is configured.

## Validation and release

- Run backend contract checks when Supabase migrations, policies, helper files or backend configuration change; see [Testing boundaries](TESTING.md).
- Run the event-trigger smoke test and synthetic two-user RLS test against Development when related SQL changes. These are manual database tests, not CI tests.
- Run Supabase security and performance advisors after schema changes.
- Distinguish repository validation, mocked browser coverage and live database verification.
