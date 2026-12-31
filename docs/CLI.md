# `cw` CLI reference

The `cw` CLI is the public command interface for application discovery, package validation and platform operations. It delegates execution to the registry, orchestration and operation packages.

For GitHub command usage, see [GitHub Actions operations](GITHUB_WORKFLOWS.md). The GitHub workflow checks out the requested revision, selects the GitHub Environment and invokes the same CLI.

## Install dependencies

Install the dependency graph from the primary workspace root before running commands:

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

Do not install providers from inside deployment or migration operations. The package manager resolves and installs declared dependencies before the operation starts.

## Command overview

```text
cw apps list [--json] [--output-dir <path>]
cw apps resolve --app <id-or-path> [--require-migrations] [--json] [--output-dir <path>]

cw workspaces prepare

cw validate packages [--group <name|all>] [--package <package-id>] [--env-file <path>]
  [--skip-dependents] [--contracts-only] [--json] [--result-file <path>] [--output-dir <path>]

cw build [--app <id-or-path> | --all] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw test [--app <id-or-path> | --all] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw test:live --profile <preview|production> [--app <id-or-path>] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw deploy --profile <preview|production> [--app <id-or-path>] [--artifact <path>] [--dry-run] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw migrate <validate|status|plan|apply> [--app <id-or-path>] [--target <migration.sql>] [--steps <count>] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]

cw workflow deploy [--app <id-or-path>] [--profile <preview|production>]
  [--stage <prepare|deploy|verify|all>] [--artifact <path>] [--dry-run]
  [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw workflow migrate <validate|status|plan|apply> [--app <id-or-path>] [--target <migration.sql>] [--steps <count>]
  [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
```

If `--app` is omitted, an operation resolves the application automatically only when exactly one application is discoverable. Use `--all` only for `build` and `test`; it executes the operation for every application discovered across the registered workspaces.

## Optional run output

Pass `--output-dir <path>` to a supported command, or set `CW_OUTPUT_DIR`, to persist a complete run under `.output/runs/` by default. The output directory must be inside the workspace. Each run includes a manifest, ordered event stream, command result and command logs, plus separate event, stdout, stderr and result files for each operation. Package-validation checks are captured separately. Generated files can be added through the platform observability package artifact API.

The output system is optional to enable. When enabled, storage failures are command failures rather than successful execution with incomplete diagnostics. Local `.output/` data is ignored by Git. The GitHub command lifecycle verifies the diagnostics inventory and complete event stream before the workflow uploads the output artifact; the artifact is retained as a workflow artifact and is not downloaded again for a redundant digest round trip. Captured event payloads, results and stdout/stderr are redacted, but should still be treated as operational data and reviewed before sharing. Explicitly registered artifacts are stored verbatim and must be reviewed separately.

## Application discovery

```sh
cw apps list
cw apps list --json
cw apps resolve --app idea-garden
cw apps resolve --app packages/apps/idea-garden
cw apps resolve --app idea-garden --require-migrations
cw apps resolve --app idea-garden --json
```

The selector can be an application ID or a path relative to any registered workspace. `--app` resolves IDs across the combined registry, and `--all` operates on every discovered application. `--require-migrations` fails when the selected application does not declare migrations.

### Registering additional workspaces

A workspace declares its configuration in the `creatorWorkspace` property of its root `package.json`. The object requires `contractVersion: 1`; additional workspace paths are relative to the declaring workspace. Each registered workspace uses its own `applications.roots` setting, or the default `packages/apps` and `apps` roots when omitted. Workspace declarations are followed transitively, with repeated roots and cycles deduplicated.

A standalone workspace uses the same application layout as Creator Workspace and registers the pinned checkout:

```json
{
  "creatorWorkspace": {
    "contractVersion": 1,
    "workspaces": [".creator-workspace"]
  }
}
```

Keep the CLI working directory at the standalone root and invoke the CLI from the checkout:

```sh
node .creator-workspace/packages/platform/cli/bin/cw.mjs apps list
node .creator-workspace/packages/platform/cli/bin/cw.mjs build --all
node .creator-workspace/packages/platform/cli/bin/cw.mjs test --app idea-garden
node .creator-workspace/packages/platform/cli/bin/cw.mjs deploy --app identity-hub --profile preview --env-file ./config/preview.env
```

The standalone workspace contributes its own `packages/apps` applications; the referenced Creator Workspace contributes its applications. `--app` resolves an application from either workspace, and `--all` for build/test includes all applications discovered across the registered workspace graph. The example deploys the upstream `identity-hub` using the standalone invocation's environment file and the application's own build/deployment contract. Running from Creator Workspace alone discovers only its own apps unless it also registers the standalone workspace. Duplicate application IDs across registered workspaces are rejected. The CLI reports each app's workspace and path.

Package validation remains scoped to the CLI's current workspace; registering an additional workspace does not merge its platform package-validation graph or install dependencies. Apps resolve providers and capabilities through their own declared package dependencies and installed package graph. The platform CLI/package distribution requirement for independent installations remains separate.

## Project commands

Root operational entry points live directly under `scripts/` with no nested helper directory. GitHub-only command resolution, workspace bootstrap, report creation and report publishing adapters live under `.github/actions/` and are invoked only by the command workflows. The root declares `@creator-workspace/platform-cli` as a workspace dependency. Independent installation still depends on platform package distribution: current platform package manifests are private workspace packages, so this CLI targeting change does not make them installable from an independent workspace. Validation and deployment scripts invoke its installed `bin/cw.mjs` entry point through `process.execPath`, bypassing the platform-specific npm `.bin` shim without duplicating CLI behavior.

```sh
npm test
npm run validate
npm run cw -- apps list
npm run cw:validate -- --group all
npm run cw:test -- --app idea-garden
npm run cw:workflow -- deploy --app idea-garden --profile preview
npm run deploy:idea-garden
npm run deploy:idea-garden:dry-run
npm run deploy:identity-hub
npm run deploy:identity-hub:dry-run
```

The root `cw` script forwards every public CLI command to the installed platform CLI. Use `npm run cw -- <complete-cw-command>` for any command or use a family shortcut (`cw:apps`, `cw:validate`, `cw:build`, `cw:test`, `cw:test:live`, `cw:deploy`, `cw:migrate`, `cw:workflow`). Pass CLI arguments after `--`, for example:

```sh
npm run cw:apps -- list --json
npm run cw:validate -- --group browser
npm run cw:test:live -- --app idea-garden --profile preview
npm run cw:workflow -- deploy --app idea-garden --profile preview
npm run cw:migrate -- validate --app idea-garden
npm run cw:migrate -- status --app idea-garden
npm run cw:migrate -- plan --app idea-garden --target 003_add_tags.sql --steps 2
npm run cw:migrate -- apply --app idea-garden --steps 2
```

- `npm test` runs the root-level test files directly under `tests/`.
- `npm run validate` runs the root test suite with a sanitized environment, then validates all declared packages through `cw validate packages`. Its default environment file and output directory are declared in `package.json`.
- Each deployment command runs the selected app's canonical Preview `prepare -> deploy -> live verify` workflow through the shared `scripts/deploy.mjs`; the root `package.json` passes the app ID explicitly. Both use `.env.preview`, specify the Preview profile explicitly, and do not run migrations. The matching `:dry-run` aliases run preparation and Wrangler dry-run without uploading or writing secrets.
- The CLI captures operation output under `.output/runs/`. Default operation output is a concise status summary; use `--json` for structured console output. The complete result remains in `command/result.json`.

The root scripts declare their default `--env-file` and `--output-dir` options in `package.json`. Override either option after `--`, for example:

```sh
npm run deploy:idea-garden -- --output-dir .output/idea-garden
npm run deploy:identity-hub:dry-run -- --env-file .env.development --output-dir .output/checks
npm run validate -- --output-dir .output/validation
```

Later command-line values override package-script defaults. Deployment shortcuts accept `--dry-run`; validation does not.

The root commands assume dependencies are installed. Copy `.env.sample` to `.env.preview` and replace its placeholders before running Preview commands.

## Package validation

Every package manifest declares `creatorWorkspaceValidation.groups`. Each package must declare a non-empty `must` group. `browser` is conventional but optional; additional named groups are allowed. `all` is reserved and derived as the deduplicated union of every declared group.

```sh
cw validate packages --contracts-only
cw validate packages
cw validate packages --group browser
cw validate packages --group all
cw validate packages --group audit
cw validate packages --package @creator-workspace/platform-registry
cw validate packages --package @creator-workspace/platform-registry --skip-dependents
cw validate packages --group all --json --result-file ./validation-result.json
cw validate packages --env-file .env.preview --output-dir .output
```

Rules:

- Every package is selected by default. `--package` narrows the run to that package and its transitive dependents.
- The default group is `must`. It contains local package tests and builds only; it must not include browser automation, live tests, deployment, database access or other outbound verification.
- `--group all` runs the deduplicated union of every declared group, including browser checks.
- `--contracts-only` validates package declarations without executing package scripts.
- `--skip-dependents` disables dependent selection for a package-targeted run.
- Validation executes declared package scripts. It does not install dependencies.

Validation is explicitly invoked by an author through the CLI or GitHub command workflow. It is not automatic on PR commits or pushes to `main`.

## Build and test

```sh
cw build --app idea-garden
cw build --all
cw test --app idea-garden
cw test --all
cw test --app identity-hub --env-file .env.development
```

`build` and `test` accept either `--app` or `--all`, never both. The application owns the build and test scripts.

## Live tests

```sh
cw test:live --app idea-garden --profile preview
cw test:live --app idea-garden --profile production
```

Live tests require an explicit profile and a deployed HTTPS application. A standalone `cw test:live` call must receive the target URL through `<APPLICATION_ID>_APP_BASE_URL` or the compatibility variable `APP_BASE_URL`. For example, `IDEA_GARDEN_APP_BASE_URL` or `APP_BASE_URL` must contain an HTTPS URL. This is for verifying an already-deployed target.

For the normal end-to-end deployment path, use `cw workflow deploy` (or the root `deploy:idea-garden` / `deploy:identity-hub` shortcut). The workflow runs local tests, builds, deploys, captures the URL returned by the deployment provider, and passes that URL directly into live verification. It does not require a separately configured static `APP_BASE_URL`. A low-level `cw deploy` command performs only the deploy operation; it does not implicitly run the live test.

## Deployment

```sh
cw deploy --app idea-garden --profile preview
cw deploy --app idea-garden --profile production
cw deploy --app idea-garden --profile preview --artifact packages/apps/idea-garden/dist
cw deploy --app idea-garden --profile preview --dry-run
```

Deployment requires an explicit profile. The artifact must already exist at the application's declared artifact directory and pass artifact-manifest verification. Build the application first or use the named deploy workflow. Add `--dry-run` to run local validation and Wrangler build checks without uploading a Worker or writing secrets.

## Migrations

```sh
cw migrate validate --app idea-garden
cw migrate status --app idea-garden
cw migrate plan --app idea-garden
cw migrate apply --app idea-garden
cw migrate plan --app idea-garden --target 003_add_tags.sql
cw migrate apply --app idea-garden --steps 2
```

Migration commands are provider-neutral at the platform/CLI boundary and do not accept deployment profiles. The application declares its migration provider, directory, optional provider schema/configuration and connection environment-variable name (`connectionEnv`, default `DATA_DATABASE_URL`).

- `validate` checks migration filenames, ordering, file safety and checksums without connecting to a database or loading the provider.
- `status` compares source migrations with the provider ledger and reports applied and pending migrations.
- `plan` is read-only and reports the selected pending migrations.
- `apply` executes pending migrations through the declared provider.
- `--target` limits plan/apply to migrations through the named source file. `--steps` limits the number of pending migrations. Both may be combined.
- Applied migration source is immutable. Changed checksums, missing source files and out-of-order ledgers fail closed.
- Apply is explicit and never runs during build, deployment, Worker startup or a generic deploy workflow. Providers own transaction and locking mechanics.

The current migration file format is ordered SQL (`NNN_description.sql`). Rollback is not inferred from arbitrary SQL; reverse operations must be authored as new forward migrations. A database provider can implement its own safe recovery capabilities in a future compatible contract extension.

## Named workflows

The deploy workflow's default stage is `all`.

```sh
cw workflow deploy --app idea-garden --profile preview
cw workflow deploy --app idea-garden --profile preview --stage prepare
cw workflow deploy --app idea-garden --profile preview --stage deploy
cw workflow deploy --app idea-garden --profile preview --stage verify
cw workflow deploy --app idea-garden --profile preview --stage all
cw workflow deploy --app idea-garden --profile preview --stage deploy --artifact packages/apps/idea-garden/dist
cw workflow deploy --app idea-garden --profile preview --dry-run
```

With `--dry-run`, the default workflow runs prepare and Wrangler dry-run, skips the upload and secret writes, and omits live verification because no new deployment exists.

The canonical sequence is:

```text
prepare: test -> build
deploy:  deploy
verify:  test:live
all:     prepare -> deploy -> verify
```

Migration workflows accept one explicit `validate`, `status`, `plan` or `apply` operation:

```sh
cw workflow migrate plan --app idea-garden
cw workflow migrate apply --app idea-garden
```

They do not accept deployment stages.

## Command validation coverage

The command surface is validated in layers so that safe local checks do not accidentally deploy applications or mutate databases.

| Command family | Automated coverage | Safe validation command |
| --- | --- | --- |
| `apps list`, `apps resolve` | CLI execution tests and GitHub adapter execution tests | `cw apps list`; `cw apps resolve --app idea-garden` |
| `validate packages` | Root CLI/workflow integration tests plus each package's declared checks | `npm run validate`; `cw validate packages --group all` |
| `build`, `test` | Application-owned build and test suites, plus CLI adapter command coverage | `cw build --all`; `cw test --all` |
| `test:live` | Application-owned live-test suites and platform testing package tests | `cw test:live --app idea-garden --profile preview` |
| `deploy`, deploy workflow | Deployment/provider tests and orchestration stage tests | `cw workflow deploy --app idea-garden --profile preview --dry-run` |
| `migrate validate`, `migrate status`, `migrate plan`, `migrate apply` | Migration/provider tests and orchestration lifecycle tests | `cw migrate validate --app idea-garden`; `cw migrate status --app idea-garden` |
| Named workflow stages | Orchestration tests cover prepare, deploy, verify, plan and apply sequencing | `cw workflow deploy --app idea-garden --profile preview --stage prepare` |

The root CLI adapter tests prepare every documented command family and execute the application-list commands through the same prepare/execute entry points used by GitHub. Package tests exercise the owning operation implementations. These checks are complementary: parsing a command does not prove its provider works, and a provider unit test does not prove the public CLI routes to it correctly.

Run the broad, non-deploying local checks with:

```sh
npm test
npm run validate
cw validate packages --group all
cw build --all
cw test --all
cw workflow deploy --app idea-garden --profile preview --dry-run
```

`npm run validate` runs root integration tests followed by every package's required `must` checks. `--group all` additionally selects optional declared groups such as browser checks. Live tests require a deployed HTTPS target. Migration source validation requires no database connection; status and planning require a configured connection. Deployment without `--dry-run` and migration apply have external side effects and are intentionally not part of the default local validation sequence; run them explicitly against the intended database endpoint.

## Environment and output options

Validation and operation commands load `.env` by default. Select another file with `--env-file`:

```sh
cw build --app idea-garden --env-file .env.development
cw migrate plan --app idea-garden --env-file .env.development
cw validate packages --env-file .env.preview
```

Shell environment variables take precedence over values from the file. Environment files must be regular non-symlink files and must not be committed.

When `CW_EXECUTION_PROFILE` is set, the CLI uses it as the default for profile-sensitive commands and rejects an explicit conflicting `--profile`. This applies to direct CLI execution as well as the GitHub command adapter, so a Preview shortcut also rejects a `.env.preview` file or inherited environment that selects Production. In GitHub, the workflow sets this value from the selected GitHub Environment; Production is therefore not selectable by a PR command or a dispatch from a non-main branch.

`--json` emits compact JSON output. `--result-file <path>` writes the structured result to a file. Both options can be used together where supported. Result files contain operation status and diagnostics, not credential values. The CLI exits non-zero when parsing, validation or an operation fails.

## Option compatibility

| Option | Supported commands |
| --- | --- |
| `--app` | `apps resolve`, build, test, test:live, deploy, migrate, workflow |
| `--all` | build, test only |
| `--group`, `--package`, `--skip-dependents`, `--contracts-only` | `validate packages` only |
| `--profile` | test:live, deploy, workflow deploy |
| `--stage` | `workflow deploy` only |
| `--artifact` | deploy, `workflow deploy` |
| `--dry-run` | deploy, `workflow deploy`; no Worker upload or secret writes |
| `--require-migrations` | `apps resolve` only |
| `--env-file` | validate packages, build, test, test:live, deploy, migrate, workflow |
| `--json` | all public commands |
| `--result-file` | validation and operation commands |

Unknown options, duplicate options, missing values and incompatible targeting are rejected.

## GitHub command adapter

PR comments and manual workflow dispatch accept one command line prefixed by `cw ` or `/cw `:

```text
cw validate packages --group must
cw test --app idea-garden
cw workflow deploy --app idea-garden --profile preview
cw workflow migrate plan --app idea-garden
```

The workflow checks out the exact PR head revision and uses Development for PR comments. A manual dispatch from `main` uses Production and the exact dispatched main revision; other branches use Development. See [GitHub Actions operations](../governance/GITHUB_WORKFLOW.md).

The internal `cw command prepare|execute --text <command>` adapter is workflow plumbing, not a public application command.
