# Platform migrations

Discovers, orders and checksums application-owned SQL migrations, then coordinates explicit plan/apply operations through the declared migration provider.

Import from `@creator-workspace/platform-migrations`. PostgreSQL connection handling, advisory locks and transaction mechanics belong to the provider package.


The runner rejects a ledger where a later source migration is marked applied while an earlier source migration remains pending. It fails closed before applying any pending SQL.
