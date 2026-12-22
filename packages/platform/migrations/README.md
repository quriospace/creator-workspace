# Platform migrations

Discovers, orders and checksums application-owned SQL migrations, then coordinates explicit plan/apply operations through the declared migration provider.

Import from `@creator-workspace/platform-migrations`. PostgreSQL connection handling, advisory locks and transaction mechanics belong to the provider package.
