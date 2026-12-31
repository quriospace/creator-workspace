# Application-owned data

## Ownership and runtime access

Each application package owns its schema and SQL migration history. Idea Garden owns the `idea_garden` schema and migrations under `packages/apps/idea-garden/database/migrations`.

The runtime Data capability exposes a narrow, allowlisted data contract. The Supabase Data provider performs user-scoped Data API operations. The platform migrations package owns SQL discovery, numeric ordering, checksum calculation, source/ledger reconciliation and plan/apply sequencing. The dedicated Supabase migrations provider supplies PostgreSQL mechanics: connection lifecycle, advisory locking, ledger reads/writes and transactional execution of one supplied migration.

The Worker obtains the trusted user ID from the Identity Hub session and passes it to the data capability. The browser never receives the Supabase service-role credential and never selects an owner ID.

The provider uses a server-only service-role credential. Service-role requests bypass RLS, so every read/update/delete applies a mandatory `user_id` scope and inserts overwrite `user_id` with the trusted session identity. Composite ownership constraints in SQL prevent cross-user relation links. RLS remains defense in depth for non-service-role access, not a substitute for provider-side scoping.

## Explicit migrations

Migrations are separate from runtime data access and are never run during build, deployment, Preview deployment or Worker startup. Each application declares its migration provider and directory, with optional provider-specific schema/configuration and a `connectionEnv` variable name (default `DATA_DATABASE_URL`). The migration engine does not select Preview or Production resources; the caller supplies the connection through its execution environment.

Use a dedicated PostgreSQL migration connection string with schema ownership privileges; do not use the service-role API key as a database password.

Local or CI execution (the caller chooses the connection):

```sh
DATA_DATABASE_URL='postgresql://…' cw migrate validate --app idea-garden
DATA_DATABASE_URL='postgresql://…' cw migrate status --app idea-garden
DATA_DATABASE_URL='postgresql://…' cw migrate plan --app idea-garden
DATA_DATABASE_URL='postgresql://…' cw migrate apply --app idea-garden
```

A GitHub workflow may supply the same variable from a selected GitHub Environment. That selection and any approval policy belong to the workflow adapter, not the migration package.

Validation requires no database connection. Status and plan are read-only. Apply serializes concurrent runs with a PostgreSQL advisory lock, applies each migration transactionally and records SHA-256 checksums. It rejects changed applied migrations and applied migrations missing from source. Never edit a migration after it has been applied; add a new migration instead.

For GitHub Actions dispatch, environment selection, confirmations and Production approval, follow [GitHub Actions operations](GITHUB_WORKFLOWS.md). For the CLI operation result and provider execution contract, see [Platform operations](PLATFORM_OPERATIONS.md).

## Identity

Guest identities and registered accounts share one user identity model. Guest-to-account conversion retains the same Auth user ID, so existing rows remain owned by the upgraded account. AI endpoints additionally require a verified non-anonymous account; Garden CRUD remains available to guest identities. The shared authentication and session model is documented in [Central identity](IDENTITY.md).
