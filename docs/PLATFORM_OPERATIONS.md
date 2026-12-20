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

The app owns its build script, test files and Worker source. `cw` writes append-only operation lifecycle events to `.creator-workspace/operations.jsonl` (override with `CW_OPERATION_JOURNAL` (a path contained within the application package)) and writes a structured failure result when `--result-file` is supplied. This is an audit/recovery record, not an automatic retry engine: inspect the last event and rerun only after confirming the operation is safe to repeat. The platform runs declared commands, filters build environment variables to the app's explicit allowlist and inspects the artifact and every declared deployment source directory for missing entries, symlinks and prohibited secret/config paths. Worker source directories packaged by Wrangler are declared as `creatorWorkspace.deployment.sourceDirectories` and are included alongside `dist/` in Preview artifacts.

## Deployments

Build first without deployment credentials. Then deploy the artifact with an explicit profile:

```sh
npm run deploy:preview --prefix packages/apps/idea-garden
npm run deploy:production --prefix packages/apps/idea-garden
```

The deploy script builds and then invokes `cw deploy --profile <profile> --artifact dist`. Package-app Preview and Production entry points call the shared `.github/workflows/deploy-app.yml` executor. Preview builds the exact prospective PR merge revision without deployment credentials. The credentialed deployment job checks out trusted `main` for the platform, provider and Wrangler configuration, stages the PR's inspected artifact and declared Worker source files into the trusted app directory, and rechecks the exact PR HEAD, validated base and merge revisions immediately before deployment. Only trusted deployment tooling receives Cloudflare credentials. The app-owned live tests run without credentials while the same app-scoped Preview lock remains held. PR-controlled Worker code receives Development runtime bindings, so those resources and secrets must remain isolated from Production. Production requires successful exact-commit Main validation and package-contracts, then builds, deploys and live-tests that same `main` commit inside one protected Production job, with secrets mapped only to the deployment step.

### Worker publication sequence

When a deployment declares runtime secrets, the Cloudflare provider uses a two-phase publish:

1. Deploy the Worker with `workers_dev: false` and without route or custom-domain declarations. The script is uploaded without a public entry point.
2. Install every declared Worker secret through Wrangler stdin.
3. Deploy the original Wrangler config to activate the intended workers.dev endpoint, routes or custom domains.

If secret installation fails, activation is never attempted and the staged Worker remains unpublished. If activation fails, the provider attempts another unpublished deployment to disable exposure. If that rollback also fails, the operation reports a critical condition and directs the operator to disable the Worker endpoint and routes immediately. This is not an atomic Cloudflare transaction: inspect the operation result before retrying and do not treat a failed operation as proof that Cloudflare made no changes.

Profiles are:
- `preview`: Development GitHub Environment and Preview resources.
- `production`: Production GitHub Environment and Production resources.

The app declares provider config paths, runtime binding allowlists and deployment source directories. `runtime.providers` declares the request-time provider packages and their non-secret configuration (including environment-variable names); the runtime validates provider metadata and composes their service factories. `deployment.provider` and `migrations.provider` are operation providers resolved only by their respective platform operations. The platform resolves the profile and validates every declared path against symlink traversal; the provider interprets its infrastructure-specific config. Credentials are not stored in the app manifest.

Preview deployment is requested on an open same-repository PR with:

```text
/deploy-app-preview packages/apps/idea-garden
```

Both application packages bootstrap their complete local `file:` dependency graph from `postinstall`. npm links local path dependencies without installing their nested dependencies, so the bootstrap walks the app's declared dependencies and devDependencies, then installs each local package in dependency order. This ensures provider dependencies (for example, the Supabase SDK) and platform operation dependencies are available when the CLI or app tests import those packages.

Production deployment is a manual **Deploy app production** workflow dispatch from `main`, with an application selection and explicit confirmation. It requires successful package validation for the exact main commit and the Production protected environment.

## Live tests

Set `APP_BASE_URL` to the deployed HTTPS URL and run:

```sh
APP_BASE_URL=https://idea-garden-preview.quriospace.workers.dev \
  npm run test:live:preview --prefix packages/apps/idea-garden
```

The platform loads the app-owned live-test module for the selected profile. Live tests run without deployment credentials and must return a verified result. They should validate the exact deployed source revision, app health, protected routes and critical application behavior.

## Database migrations

Migrations are explicit. They are not run by build, deploy or Worker startup.

```sh
DATA_DATABASE_URL='postgresql://…' npm run migrate:preview:plan --prefix packages/apps/idea-garden
DATA_DATABASE_URL='postgresql://…' npm run migrate:preview --prefix packages/apps/idea-garden
```

Production equivalents use `migrate:production:plan` and `migrate:production`. Use the dedicated PostgreSQL connection string for the selected target, not a Supabase service-role API key. In GitHub Actions, dispatch **Migrate app Preview** or **Migrate app Production**. Each entry point fixes its target profile; select the app and operation, then enter the required confirmation. Both call the same reusable migration executor. The selected GitHub Environment supplies its own `DATA_DATABASE_URL`.

Responsibility is split deliberately:

- **Platform migrations** discovers SQL files, validates names and numeric order, rejects symlinks, computes checksums, compares source files with the applied ledger, rejects missing/changed applied files, builds the plan and sequences pending migrations.
- **Supabase migrations provider** supplies PostgreSQL-specific connection handling, schema-scoped advisory locking, ledger reads, schema/ledger creation during apply, and one-migration transactions with atomic checksum recording.
- **Supabase Data provider** remains the runtime Data API adapter; it does not own migration execution.

The provider exposes `withLock({ connectionString, schema, mode }, callback)`. If connection preflight cannot reach PostgreSQL, the diagnostic explains endpoint reachability and recommends the Supabase Session pooler connection string when direct connectivity is unavailable (for example, on IPv4-only runners). The callback receives only `readApplied()` and `applyMigration(migration)`. Plan mode does not create schemas or ledger tables. Apply is serialized and each migration plus its checksum is committed transactionally. Applied migration files are immutable; add a new migration rather than editing one already applied.

## Structured results

Every operation emits a JSON result containing operation, application ID, profile where applicable, source revision, status, timestamps, data and normalized diagnostics. The CLI can emit compact JSON with `--json` or write a result file with `--result-file`. Result payloads must never contain credential values.

## Security model

- Build, local tests and live tests execute without deployment credentials.
- Preview deployment uses platform/provider code and Wrangler configuration from trusted `main`; only the inspected app artifact and declared Worker source files come from the authorized PR merge revision. The workflow verifies the app identity, provider, artifact and source-directory contract against the trusted manifest, verifies artifact hashes, and rechecks PR freshness immediately before deployment. App-owned live tests run without credentials inside the same app-scoped concurrency job. Cloudflare deployment credentials are not exposed to PR-controlled deployment code; the deployed Worker receives only Development runtime bindings. Those Development resources and secrets must remain isolated from Production. Production uses the exact validated `main` revision for source and deployment code inside the protected Production environment.
- When runtime secrets are declared, the Cloudflare provider stages the Worker without public entry points, installs secrets, then deploys the original config. Secret-upload failure leaves the staged Worker unpublished; activation failure triggers an unpublished redeploy. Rollback failure requires immediate operator intervention to disable exposure.
- The artifact may come from a PR merge revision but is inspected before deployment. Build writes `.creator-workspace-artifact.json`, a deterministic manifest binding the application identity, source revision, artifact file hashes and declared Worker source hashes. The trusted deployment path verifies its digest and every file hash before invoking the provider.
- Only explicitly declared runtime bindings are installed; CI/deployment credentials are prohibited.
- Preview maps to Development resources. Production requires a separate protected environment and explicit dispatch.

## Shared platform contracts

`@creator-workspace/platform-contracts` is the root contract dependency for the platform packages and providers. It exports versioned application/provider manifest validation, the `preview`/`production` profile vocabulary, operation kinds, normalized requests and contexts, artifact descriptors, normalized operation results/diagnostics, typed platform errors, and deployment/migration/runtime provider interface validators. The package root also publishes TypeScript declarations. Operation packages own execution; the contracts package owns the stable shapes and validation rules.
