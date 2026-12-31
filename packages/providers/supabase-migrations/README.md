# Supabase migrations provider

PostgreSQL implementation of the platform migration provider contract.

Import `createMigrationProvider` from `@creator-workspace/provider-supabase-migrations`. The provider owns PostgreSQL connection management, advisory locking, the `cw_schema_migrations` ledger and per-migration transactions. It requires a schema in the application migration declaration and a PostgreSQL connection string supplied by the caller.

The provider does not discover, order, checksum or select application migration files. Those responsibilities belong to `@creator-workspace/platform-migrations`. The provider accepts read-only `status` and `plan` sessions and creates its schema/ledger only during explicit `apply`.

Connection failures are reported without exposing credentials. For Supabase projects where direct database connectivity is unavailable, use the Session pooler endpoint. Never use a Supabase service-role API key as a PostgreSQL password.
