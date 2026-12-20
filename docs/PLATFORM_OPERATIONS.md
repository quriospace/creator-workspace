# Platform operations

The package platform can be operated from an application package or repository root. Install the app's declared dependencies, then use its npm scripts or the `cw` CLI. The CLI discovers managed applications from the current repository; it does not scan installed dependencies.

## Workspace discovery and local environment

From the repository root, list applications discovered in `packages/apps/` and `apps/`, or in configured application roots:

```sh
node packages/platform/cli/bin/cw.mjs apps list
node packages/platform/cli/bin/cw.mjs build --app idea-garden
node packages/platform/cli/bin/cw.mjs test --all
node packages/platform/cli/bin/cw.mjs build --all
```

Discovery checks the repository root itself for an application contract and the direct child directories of the default roots. It does not recursively scan arbitrary directories, `node_modules`, installed kit dependencies, capabilities or providers. A consumer can add `creator-workspace.config.json`:

```json
{
  "applications": {
    "roots": ["apps", "services"]
  }
}
```

Each root must be a safe repository-relative path and contains direct application directories. Application IDs must be unique. `--app` accepts an application ID or its repository-relative/absolute path. `--all` is deliberately limited to sequential build and local-test operations; deploy and migration always require one explicitly selected application. A multi-app operation stops at the first failure.

The CLI loads `.env` from the current working directory by default, or a selected file with `--env-file .env.preview`; `CW_ENV_FILE` can select the default file. Shell-provided variables always override file values. The parser supports simple `KEY=value`, `export KEY=value`, quoted values and comments; it does not perform variable expansion. Environment files must be regular non-symlink files. `.env` and `.env.*` are ignored by Git (except `.env.example`), and secrets must never be committed. Build commands receive only the application's declared build-environment allowlist; local tests receive a restricted non-secret environment; deployment/live-test/migration operations receive the explicitly selected local environment.

Example local operations:

```sh
node packages/platform/cli/bin/cw.mjs deploy --app idea-garden --profile preview --artifact packages/apps/idea-garden/dist --env-file .env.preview
node packages/platform/cli/bin/cw.mjs migrate plan --app idea-garden --profile preview --env-file .env.preview
```

For an independent consumer repository whose root package is itself an application, run `cw apps list`, `cw build` and other commands from that repository root after installing the platform CLI dependency. A standalone repository can also configure `applications.roots` for multiple applications.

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

## End-to-end workflows

Standalone commands such as cw build, cw test, cw deploy and cw migrate call their operation packages directly after application resolution. Use a named workflow when you want the complete lifecycle coordinated by the platform:

    cw workflow deploy --app idea-garden --profile preview
    cw workflow migrate plan --app idea-garden --profile preview
    cw workflow migrate apply --app idea-garden --profile preview

The deploy workflow defines three stages: prepare runs local tests then builds; deploy publishes the previously built and verified artifact; verify runs live tests. A local invocation runs all stages in order. GitHub invokes the same stages in separate jobs so build/test and live verification remain credential-free and only the deployment job receives Development or protected Production credentials. GitHub retains revision authorization, environment approvals, permissions, concurrency and cross-job artifact transfer.

The CLI loads .env by default, or a selected file through --env-file; shell environment variables take precedence. Environment files must be regular non-symlink files, support simple assignments, export syntax, quotes and comments, and are never printed. Keep secrets out of source control.

## Deployments

Build first without deployment credentials. Then deploy the artifact with an explicit profile:

```sh
npm run deploy:preview --prefix packages/apps/idea-garden
npm run deploy:production --prefix packages/apps/idea-garden
```

The deploy script builds and then invokes `cw deploy --profile <profile> --artifact dist`. Package-app Preview and Production entry points call the shared `.github/workflows/deploy-app.yml` executor. Preview builds and tests the exact prospective PR merge revision without deployment credentials, then checks out that same merge revision for deployment. The PR's platform CLI, deployment package, provider implementation, app manifest, Wrangler configuration and Worker source are therefore exercised together as one integrated revision. The artifact manifest and file hashes are verified, and the exact PR HEAD/base/merge plus validation checks are rechecked immediately before deployment. Only the deployment step receives Development credentials; live tests run afterward without credentials while the same app-scoped Preview lock remains held. This intentionally trusts authorized same-repository PR code with Development credentials. Development Cloudflare tokens/resources and Supabase projects/data must be least-privilege, isolated from Production and safe to modify with arbitrary PR-controlled code. Do not replace the PR checkout with trusted `main`: doing so would stop Preview from testing platform/provider changes made by the PR. Production is different by design: it builds, deploys and live-tests only the exact validated `main` commit inside the protected Production environment, with secrets mapped only to the deployment step.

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
- Preview deploys platform/provider/application code and Wrangler configuration from the exact authorized PR merge revision that was built and tested. The workflow verifies the artifact manifest and file hashes, then rechecks PR freshness and exact-HEAD validation immediately before deployment. Only the deployment step receives Development credentials; live tests run without credentials inside the same app-scoped concurrency job. This deliberately trusts authorized same-repository PR code with Development credentials, so Development tokens, Workers, Supabase projects/data, Turnstile configuration and all reachable services must be isolated from Production and safe for arbitrary PR-controlled code. Never use a Development credential that can access Production. Production uses the exact validated `main` revision for source and deployment code inside the protected Production environment.
- When runtime secrets are declared, the Cloudflare provider stages the Worker without public entry points, installs secrets, then deploys the original config. Secret-upload failure leaves the staged Worker unpublished; activation failure triggers an unpublished redeploy. Rollback failure requires immediate operator intervention to disable exposure.
- The artifact may come from a PR merge revision but is inspected before deployment. Build writes `.creator-workspace-artifact.json`, a deterministic manifest binding the application identity, source revision, artifact file hashes and declared Worker source hashes. The trusted deployment path verifies its digest and every file hash before invoking the provider.
- Only explicitly declared runtime bindings are installed; CI/deployment credentials are prohibited.
- Preview maps to Development resources. Production requires a separate protected environment and explicit dispatch.

## Shared platform contracts

`@creator-workspace/platform-contracts` is the root contract dependency for the platform packages and providers. It exports versioned application/provider manifest validation, the `preview`/`production` profile vocabulary, operation kinds, normalized requests and contexts, artifact descriptors, normalized operation results/diagnostics, typed platform errors, and deployment/migration/runtime provider interface validators. The package root also publishes TypeScript declarations. Operation packages own execution; the contracts package owns the stable shapes and validation rules.
