# Application-owned data

## Ownership model

The package platform uses one Supabase project per environment, not one project per application. Each application owns a PostgreSQL schema, SQL migrations, tables, indexes, constraints, policies, and seed data. Cross-application tables are not created by default; introduce a shared schema only for a concrete cross-app domain with an explicit owner.

Identity remains centralized in Identity Hub. Application-owned rows reference `auth.users.id` through `user_id`; they do not create a second users table. Guest identities may save data too; the stable Auth user ID remains the owner when a guest upgrades to a permanent account.

## Package boundaries

- `@creator-workspace/provider-supabase-data` owns the Supabase JS client, provider-specific Data API access, and PostgreSQL migration execution.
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

For a pre-merge Development migration test, provide only the source PR number. The workflow verifies that the PR targets this repository's `main`, is open or merged, and is not from a fork. It reads the PR's current head SHA from GitHub and checks out that immutable SHA for the run. You do not need to look up or enter a commit hash. If the PR is updated after the workflow resolves its head, that run continues using the already-pinned revision; dispatch a new run to use the newer PR head. Pre-merge source PRs are rejected for Production. Once the implementation is merged, omit the source PR input and migrations use `main` normally.

The workflow never runs for a push or pull request. Its GitHub Environment secret `DATA_DATABASE_URL` is exposed only to the final migration step; install and source-validation steps do not receive it. Configure the secret separately in both `Development` and `Production`; Production should have environment protection rules. The action's manual confirmation is not a substitute for reviewing the SQL or protecting the Production environment.

### GitHub Actions database connectivity

GitHub-hosted runners are IPv4-only. Supabase direct database endpoints (`db.<project-ref>.supabase.co`) are IPv6-only by default, so using a direct connection string in `DATA_DATABASE_URL` fails with `ENETUNREACH` before PostgreSQL authentication. For this workflow, configure `DATA_DATABASE_URL` with the **Shared pooler → Session mode** connection string copied from the Supabase Dashboard's **Connect** panel. Session mode uses port `5432`, is IPv4-compatible, and preserves the session-level advisory lock used by this migration runner. Do not use Transaction mode (port `6543`), because the migration runner holds a session advisory lock across multiple transactions. The workflow detects the usual Supabase direct hostname and stops with an actionable error instead of attempting an unreachable connection.

The runner uses a PostgreSQL advisory lock, transaction per migration, and a SHA-256 migration ledger. It skips already-applied migrations and fails if an applied migration's checksum changes. Never edit an applied migration; add a new numbered SQL file. Do not use the Supabase service-role API key as a PostgreSQL connection password.

## Supabase project setup

For each environment:

1. Create one Supabase project for that environment.
2. Add the app-owned schema (for Idea Garden, `idea_garden`) to **Settings → API → Exposed schemas** so the Supabase Data API can address it.
3. Configure the app's runtime variable `SUPABASE_URL` and secret `SUPABASE_SERVICE_ROLE_KEY`.
4. Configure the GitHub Environment secret `DATA_DATABASE_URL` with the shared Session pooler connection string for the matching environment.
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

## Development browser validation

Manual browser testing of the Idea Garden Development deployment confirmed:

- Guest users can create collections and create, edit, and delete ideas.
- Logged-in users can perform the same operations.
- Each tested guest/logged-in identity sees only its own data.
- Upgrading a guest profile to a permanent account preserves the guest-created data; the upgraded account can continue using that data.

This verifies the tested application flows end to end against the Development database. It is a manual functional result, not an automated test or a substitute for separate provider, migration, and security review. The initial API failure was resolved by adding the app-owned `idea_garden` schema to Supabase **Settings → API → Exposed schemas**.

