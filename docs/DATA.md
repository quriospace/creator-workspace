# Application-owned data

## Ownership model

The package platform uses one Supabase project per environment, not one project per application. Each application owns a PostgreSQL schema, SQL migrations, tables, indexes, constraints, policies, and seed data. Cross-application tables are not created by default; introduce a shared schema only for a concrete cross-app domain with an explicit owner.

Identity remains centralized in Identity Hub. Application-owned rows reference `auth.users.id` through `user_id`; they do not create a second users table. Guest identities may save data too; the stable Auth user ID remains the owner when a guest upgrades to a permanent account.

## Package boundaries

- `@creator-workspace/provider-supabase-data` owns Supabase JS client construction, provider-specific Data API access, and PostgreSQL migration execution.
- `@creator-workspace/capability-data` exposes a provider-neutral, allowlisted data operation contract. It validates the authenticated user context and application-declared table names.
- Each application owns domain operations, SQL, migrations and RLS policies.
- The platform validates application data configuration and provides the explicit `migrate` command. It never runs migrations during build, deploy, preview deployment or Worker startup.

The first implementation uses the Supabase service-role key inside the application Worker because consumer apps receive trusted user metadata from Identity Hub, not a Supabase JWT. Service-role requests bypass RLS. Consequently, the provider enforces ownership on every operation: reads, updates and deletes include `user_id = trusted Hub user ID`; inserts overwrite `user_id` with that ID; updates cannot change `user_id`. Composite foreign keys also prevent cross-user relationships. RLS is enabled and owner policies are included as defense in depth for non-service-role access paths, but those policies do not execute for service-role requests. Never expose the service-role key to browsers, client bundles, logs, or application configuration.

This is a deliberate first server-side model, not an assertion that RLS protects service-role requests. A future user-JWT data path can use RLS directly if the identity architecture deliberately introduces a short-lived, audience-bound token exchange; the shared identity cookie itself must not be treated as a Supabase JWT.

## Application manifest

Applications that use persistence declare:

```json
{
  "creatorWorkspace": {
    "data": {
      "provider": "@creator-workspace/provider-supabase-data",
      "schema": "my_app",
      "migrations": "./database/migrations"
    },
    "capabilities": {
      "data": {
        "package": "@creator-workspace/capability-data",
        "version": "^1.0.0",
        "config": { "tables": ["records"] }
      }
    }
  }
}
```

The provider is installed as an application dependency. The capability table allowlist is intentionally explicit. Domain handlers should expose narrowly scoped operations rather than accepting arbitrary SQL, table names, or client-supplied user IDs.

## Explicit migration action

Migrations are an operator action only. For local/manual execution, set exactly one environment-specific connection variable:

```sh
DATA_DEVELOPMENT_DATABASE_URL='postgresql://…' \
  npm run platform --prefix packages/platform -- migrate \
  --app packages/apps/idea-garden --environment development
```

The repository also provides **Actions → Migrate application database**. It is workflow-dispatch only, requires the `main` branch and the literal confirmation `MIGRATE`, and requires an explicit application path and Development or Production target. By default it migrates the application code at the workflow's own `main` revision.

For a pre-merge Development migration test only, an operator may additionally provide a source PR number and its exact current head SHA. The workflow verifies that the PR targets this repository's `main`, is open or merged, is not from a fork, and still has the supplied head SHA; it then checks out that immutable commit. This is an explicit execution of unmerged code with database credentials. Only use it after reviewing the exact PR head and its SQL migration. If the PR head changes, the workflow rejects the stale SHA and requires a fresh review and confirmation. Pre-merge source PRs are rejected for Production. Once the implementation is merged, omit both source inputs and migrations use `main` normally.

The workflow never runs for a push or pull request. Its GitHub Environment secret `DATA_DATABASE_URL` is exposed only to the final migration step; install and source-validation steps do not receive it. Configure the secret separately in both `Development` and `Production`; Production should have environment protection rules. The action's manual confirmation is not a substitute for reviewing the SQL or protecting the Production environment.

The runner uses a dedicated direct or session-mode PostgreSQL connection (not transaction-pooler mode, because it holds a session advisory lock), transactional migrations and a SHA-256 migration ledger. It skips already-applied migrations and fails if an applied migration's checksum changes. Never edit an applied migration; add a new numbered SQL file. Do not use the Supabase service-role API key as a PostgreSQL connection password.

## Supabase project setup

For each environment:

1. Create one Supabase project for that environment.
2. Add the app-owned schema (for Idea Garden, `idea_garden`) to **Settings → API → Exposed schemas** so the Supabase Data API can address it.
3. Configure the app's runtime variable `SUPABASE_URL` and secret `SUPABASE_SERVICE_ROLE_KEY`.
4. Configure a separate database connection secret `DATA_DATABASE_URL` in the matching GitHub Environment for explicit migrations.
5. Keep Development and Production projects, credentials and data fully separate.

The Development preview workflow expects repository variable `DEVELOPMENT_VITE_SUPABASE_URL` and repository secret `DEVELOPMENT_SUPABASE_SERVICE_ROLE_KEY`. These must point to the Development project, never Production.

Free-plan database size and compute quotas apply to the shared environment project, not independently to each schema. Schemas isolate ownership and migration lifecycle; they do not isolate compute or storage quotas.

## Idea Garden reference flow

Idea Garden demonstrates four related tables:

- `collections`: user-owned collections.
- `ideas`: user-owned ideas that belong to a collection.
- `tags`: reusable user-owned tags.
- `idea_tags`: many-to-many idea/tag relationships.

The app exposes same-origin APIs for listing the garden, creating collections, creating and editing tagged ideas, and deleting ideas. Browser code never receives Supabase credentials. The Worker obtains the identity profile from Identity Hub and supplies the user ID to the data capability. Deleting an idea cascades its join rows. Composite foreign keys include `user_id` so a user cannot attach another user's collection or tag to their rows.
