# Platform migrations

Provider-neutral migration discovery, source validation, ledger reconciliation, planning and explicit application for application-owned migration files.

Import from `@creator-workspace/platform-migrations`. The public API exposes:

- `discoverMigrations(directory)` and `validateMigrationSource(migrations)` for source inspection.
- `validateMigrations(options)` for application-declared source validation without a database connection or provider load.
- `getMigrationStatus(options)` for applied/pending ledger inspection.
- `planMigrations(options)` for a read-only execution plan.
- `applyMigrations(options)` for explicit execution.
- `runMigrations(options)` as the common operation entry point, and `executeMigrations(options)` for provider-driven execution.

## Application declaration

An application declares `provider` and `directory`. Optional `schema` and `config` values are passed to its provider. Optional `connectionEnv` selects the environment variable containing the provider connection string; it defaults to `DATA_DATABASE_URL`.

The migration engine does not select environments, profiles, branches or deployment targets. The caller supplies the connection value. Local scripts, GitHub Actions and app-specific workflows use the same API and CLI.

## Source and execution semantics

The current source format is ordered SQL files named `NNN_description.sql`. Discovery rejects malformed names, duplicate numeric sequences, empty files and symlinked migration paths, and computes SHA-256 checksums. Validation checksums the source without connecting to a database.

Status and plan reconcile source against the provider ledger and fail closed for changed applied migrations, applied migrations missing from source, duplicate ledger rows, invalid checksums or out-of-order application. Plan is read-only. Apply executes only pending migrations selected by optional `target` and `steps` limits.

The provider owns connection lifecycle, locking, ledger persistence and transaction mechanics. The engine owns source ordering, checksums, drift detection and execution sequencing. Failed observers cannot replace the original migration error.

There is intentionally no automatic rollback of arbitrary SQL. Applications recover through new forward migrations; provider-specific recovery can be added behind a compatible provider contract when a concrete use case requires it.
