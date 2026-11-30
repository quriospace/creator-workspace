# Migration history

These files are an ordered, append-only history for Supabase environments. Do not delete, rename, reorder, or edit a migration after it has been applied to a shared database.

## Demo membership policy history

The following migrations are retained because all three versions are already recorded as applied in the development Supabase project:

- `20261129161657_optimize_demo_membership_policy.sql`
- `20261129161716_optimize_demo_membership_policy.sql`
- `20261129161824_optimize_demo_membership_policy.sql`

The first two files are byte-for-byte duplicates. The third repeats the policy replacement with a slightly different expression for reading the anonymous JWT claim. These are historical iterations, not three independent features.

They are intentionally retained to keep the repository's migration history aligned with the existing development database. Removing an applied migration file would leave that database with a recorded migration that is missing from the repository and can cause migration-history drift for future operators.

## Future baseline cleanup

For a future major template baseline, create a fresh, consolidated migration set and document a deliberate database adoption/reset path for new workspaces. Do not rewrite this already-applied history in place. Until then, new schema changes should be added as new, narrowly scoped migrations.
