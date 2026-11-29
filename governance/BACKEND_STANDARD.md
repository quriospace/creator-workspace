# Workspace Backend Standard v1

## Provider responsibilities
- GitHub is the source of truth for application code, SQL migrations, configuration and release history.
- Cloudflare Workers Static Assets and Workers Builds provide production hosting and branch previews.
- Supabase provides one shared backend per creator workspace: Auth, PostgreSQL, Row Level Security (RLS), and later Edge Functions.
- Each independent creator/workspace owns its own Supabase organization and project. Never point unrelated template users at one shared database.

## Environment model
1. Use the existing free Supabase project as the development/test backend for the initial kit.
2. Create a separate production project before apps handle real user data. Check current free limits and inactivity behavior before provisioning.
3. Apply committed migrations to development first. Avoid database branches for routine previews because they may incur compute charges.
4. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Cloudflare Workers Builds Preview and Production environments. These values are browser-visible.
5. Never place service-role keys, secret keys, passwords, tokens or real user records in Git, browser code, PR previews or ChatGPT messages.

## Identity and data model
- Supabase Auth owns credentials, password hashes, sessions, email verification and recovery. Do not create a password/credentials table.
- `profiles` stores non-secret profile fields keyed by the Auth user UUID.
- `workspace_apps` is the allowlisted app registry.
- `workspace_admins` identifies workspace administrators.
- `app_memberships` grants a user access to an app.
- `app_records` stores user-owned JSON records with both `app_id` and `owner_id`.

The database enforces app membership and row ownership with RLS. Hiding UI elements is not authorization.

## Initial onboarding
1. Apply migrations from `supabase/migrations/` to the development project.
2. Invite test users through Supabase Auth; keep public signup disabled initially.
3. Register apps in `workspace_apps` and assign test memberships.
4. Test with invented users and data only.

## App integration contract
Every app uses the same Supabase project URL and publishable key, then accesses only its own `app_id`. The authenticated session is the source of identity; never trust an arbitrary owner_id from a form.

The React starter includes a Supabase client factory. Copy `.env.example` to `.env.local` for local work. Set `VITE_SUPABASE_APP_ID` to the project's stable ID. All `VITE_*` values are embedded in browser code; never put privileged secrets in them.

Apps should use stable IDs from `projects/<id>/project.json`. Keep app-specific data in `app_records.payload` with a documented JSON shape per app. Prefer dedicated tables and migrations when an app's data becomes relational or needs stronger constraints.

## Preview and production
- Cloudflare Worker branch previews use the development Supabase project and synthetic test accounts only.
- Production apps use a separate Supabase project before real user data is stored.
- Do not copy production data into development.
- Configure Supabase Auth redirect URLs for the intended origins; avoid broad wildcard redirects.
- A branch preview is public unless hosting access protection is configured.

## Validation and release
- Review migrations before applying them.
- Run pgTAP against the development project after migration.
- Test actual cross-user, cross-app and unauthorized access behavior.
- Use Supabase advisors after schema changes.
- A successful repository CI check is not proof that a live Supabase project or Worker deployment is configured.
