# Supabase migrations provider

PostgreSQL migration provider implementing the platform migration session interface with connection management, advisory locking, a migration ledger and transactional application.

Import `createMigrationProvider` from `@creator-workspace/provider-supabase-migrations`. The provider does not discover or order application SQL files; those responsibilities belong to platform migrations.
