# Workspace Backend Standard v1

Read this alongside [the Platform Contract](PLATFORM_CONTRACT.md). Supabase is the default optional backend, not a mandatory dependency for every project.

## Workspace opt-in

Supabase validation is enabled only when `creator/preferences.json` contains `preferences.backend.supabase: true`. The template sets this to `true` because Idea Garden uses the backend. A backend-free consumer may set it to `false`, remove the sample/backend files and omit all Supabase credentials; validation and builds then skip Supabase requirements. Keep `@supabase/supabase-js` in the individual app package only when that app imports the Supabase helpers.

## Provider responsibilities
- GitHub is the source of truth for code, SQL migrations, configuration and release history.
- Cloudflare Workers Static Assets and Workers Builds provide hosting and branch previews.
- Supabase provides one shared backend per creator workspace: Auth, PostgreSQL, RLS and later Edge Functions.
- Each independent creator/workspace owns its own Supabase project. Never point unrelated template users at one shared database.

## Environment model
1. Use a development Supabase project for development and synthetic test data.
2. Create a separate production project before apps handle real user data. Check current free limits and cost before provisioning.
3. Apply reviewed, committed migrations to development first. Do not create database branches for routine previews without checking cost.
4. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and project-specific `VITE_SUPABASE_APP_ID` in Cloudflare environments. These values are browser-visible.
5. Never place service-role/secret keys, passwords, tokens or real user records in Git, browser code, PR previews or chat.

## Identity and data model
- Supabase Auth owns credentials, password hashes, sessions, email verification and recovery. Never create a password table.
- `profiles` stores non-secret profile fields keyed by Auth user UUID.
- `workspace_apps` is the allowlisted app registry. Demo access is off by default.
- `workspace_admins` identifies workspace administrators.
- `app_memberships` grants a user access to an app.
- `app_records` stores JSON records with both `app_id` and `owner_id`.
- RLS is the authorization boundary. Hiding UI controls is not authorization.

## Standard client contract
New React/Vite projects inherit a Supabase client factory and typed workspace-data helpers from the starter. Use stable project ID as `app_id`. The authenticated user's ID must come from the Supabase session, not a client-supplied form field.

Use `app_records` for small app-specific JSON records with a documented payload shape. Add dedicated tables and migrations when relational constraints, reporting or query volume justify them. Static projects should not import Supabase or require environment variables.

## Authentication modes
- `none`: default. No authentication or backend configuration.
- `supabase-auth`: project-specific permanent identity flow; public registration is not enabled by default.
- `supabase-anonymous-demo`: optional one-click, per-visitor temporary identity for a designated demo app only.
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
- Review migrations before applying them.
- Run pgTAP/schema checks and the event-trigger smoke test against development.
- Test actual cross-user and cross-app access with two independent identities; a schema smoke test alone is insufficient.
- Run Supabase security and performance advisors after schema changes.
- Distinguish repository validation from live database verification.
