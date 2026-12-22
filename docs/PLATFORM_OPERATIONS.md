# Platform operations

The package platform is operated from an application package. Install the app's declared dependencies, then use its npm scripts or the `cw` CLI.

## Local operations

From the repository root, install the selected app and its platform dependencies:

```sh
npm install --prefix packages/apps/idea-garden
```

Run application tests and build:

```sh
npm exec --prefix packages/apps/idea-garden -- cw test
APP_CONFIG_IDENTITY_HUB_URL=https://identity-hub-preview.quriospace.workers.dev \
  npm exec --prefix packages/apps/idea-garden -- cw build
```

The app owns its build script, test files and Worker source. `cw` writes append-only operation lifecycle events to `.creator-workspace/operations.jsonl` (override with `CW_OPERATION_JOURNAL`, which must remain inside the application package) and writes a structured failure result when `--result-file` is supplied. This is an audit/recovery record, not an automatic retry engine: inspect the last event and rerun only after confirming the operation is safe to repeat.

The platform runs declared commands, filters build environment variables to the app's explicit allowlist and inspects the artifact and every declared deployment source directory for missing entries, symlinks and prohibited secret/config paths. Worker source directories packaged by Wrangler are declared as `creatorWorkspace.deployment.sourceDirectories` and are included alongside `dist/` in Preview artifacts.

## Deployments

Build first without deployment credentials. Then deploy the artifact with an explicit profile:

```sh
npm run deploy:preview --prefix packages/apps/idea-garden
npm run deploy:production --prefix packages/apps/idea-garden
```

The deploy script builds and then invokes `cw deploy --profile <profile> --artifact dist`. The deployment operation consumes an already-built artifact; it does not run an application build or lifecycle hook while deployment credentials are present.

The Cloudflare deployment provider owns Wrangler configuration/invocation and the Worker publication sequence. When runtime secrets are declared, it stages the Worker without public entry points, installs declared secrets through Wrangler stdin, then deploys the original configuration to activate the intended endpoint. Secret-installation failure prevents activation. Activation failure triggers an unpublished redeploy attempt. If rollback also fails, the operation reports a critical condition and the operator must disable the Worker endpoint and routes immediately. This is not an atomic Cloudflare transaction: inspect the operation result before retrying and do not interpret a failed operation as proof that Cloudflare made no changes.

Profiles are exactly `preview` and `production`. Their GitHub Environment mapping, source-revision checks, authorization, credential delivery and deployment procedures are defined in [GitHub Actions operations](../governance/GITHUB_WORKFLOW.md). The application manifest declares provider config paths, runtime binding allowlists and deployment source directories; credentials are not stored in the manifest.

## Live tests

Set `APP_BASE_URL` to the deployed HTTPS URL and run:

```sh
APP_BASE_URL=https://idea-garden-preview.quriospace.workers.dev \
  npm run test:live:preview --prefix packages/apps/idea-garden
```

The platform loads the app-owned live-test module for the selected profile. Live tests run without deployment credentials and must return a verified result. They should validate the exact deployed source revision, app health, protected routes and critical application behavior. See [Browser verification and Playwright](../governance/PLAYWRIGHT.md) for browser-test ownership and safety.

## Database migrations

Migrations are explicit plan/apply operations, separate from build, deploy and Worker startup. The platform discovers SQL files, validates names and numeric order, rejects symlinks, computes checksums, compares source files with the applied ledger, rejects missing/changed applied files, builds the plan and sequences pending migrations.

The Supabase migrations provider supplies PostgreSQL-specific connection handling, schema-scoped advisory locking, ledger reads, schema/ledger creation during apply, and one-migration transactions with atomic checksum recording. The Supabase Data provider remains the runtime Data API adapter; it does not own migration execution.

The provider exposes `withLock({ connectionString, schema, mode }, callback)`. If connection preflight cannot reach PostgreSQL, the diagnostic explains endpoint reachability and recommends the Supabase Session pooler connection string when direct connectivity is unavailable (for example, on IPv4-only runners). The callback receives only `readApplied()` and `applyMigration(migration)`. Plan mode does not create schemas or ledger tables. Apply is serialized and each migration plus its checksum is committed transactionally. Applied migration files are immutable; add a new migration rather than editing one already applied. Application-owned schema and data-access security are documented in [Application-owned data](DATA.md).

## Structured results and contracts

Every operation emits a JSON result containing operation, application ID, profile where applicable, source revision, status, timestamps, data and normalized diagnostics. The CLI can emit compact JSON with `--json` or write a result file with `--result-file`. Result payloads must never contain credential values.

`@creator-workspace/platform-contracts` is the root contract dependency for platform packages and providers. It exports versioned application/provider manifest validation, the `preview`/`production` profile vocabulary, operation kinds, normalized requests and contexts, artifact descriptors, normalized operation results/diagnostics, typed platform errors, and deployment/migration/runtime provider interface validators. The package root also publishes TypeScript declarations. Operation packages own execution; the contracts package owns stable shapes and validation rules.
