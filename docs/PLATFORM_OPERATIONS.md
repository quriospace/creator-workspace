# Platform operations

The package platform is operated through application packages and the `cw` CLI. Application packages
own their build, tests, manifest, deployment declaration and migration declaration. Platform
packages own reusable operation contracts and execution.

## Package boundaries

- **Registry** discovers and validates workspace registrations, the transitive workspace graph, application/package manifests and package dependency relationships. It resolves selectors and supplies discovered records; it does not select validation checks or expand dependent-package validation.
- **Workspaces** materializes registered workspace sources through Git, verifies the resulting graph and prepares each workspace's dependencies independently.
- **Operation packages** implement build, deployment and migration behavior. Platform validation owns validation policy, target coordination, script execution, native live-test execution and aggregate results.
- **Orchestration** sequences named application workflow stages and publishes parent/child task lifecycle and output events. It does not capture output, persist files, inspect run directories or aggregate results; observability owns those responsibilities.
- **CLI** is the public command adapter. It parses commands, loads environment files, resolves applications and dispatches to platform services, including platform-validation.
- **GitHub Actions** selects the source revision and GitHub Environment, checks out the exact caller revision, bootstraps the platform CLI and invokes the trusted command adapter.

GitHub Actions owns the command trigger trust boundary and GitHub Environment selection; the CLI and platform packages own command behavior and credential use. Platform executors restrict the environment exposed to application-owned build scripts, validation scripts and in-process live-test modules through explicit allowlists. Runtime request composition remains separate from platform operations.

## Install dependencies

Install dependencies from the repository root before running commands:

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

The npm workspace graph links internal packages by package name and declared version. Application packages do not run monorepo bootstrap scripts from `postinstall`. Deployment, migration and package validation do not install provider/package dependencies dynamically; they load the dependency graph already installed by the package manager.

## Local commands and environment

Copy the root `.env.sample` to `.env.preview` and replace every placeholder before running local Preview operations. The sample documents the variable names shared with the GitHub Development Environment; it contains no usable credentials. Set both `SUPABASE_URL` and `IDENTITY_PROVIDER_URL` to the same Supabase project URL: the data provider reads the former, while the Identity Hub Worker reads the latter.

Platform validation loads live-test modules in-process with a temporarily restricted `process.env`. Because environment variables are process-global, live validation must remain sequential. Do not run concurrent live checks in one process; isolated subprocess execution is the appropriate prerequisite before introducing concurrency.

The CLI loads `.env` by default for operations and validation execution commands that may consume environment configuration; the read-only `cw validate plan` command and registry-only commands do not load it. `npm run validate` delegates directly to `cw validate workspaces`, so it follows the same environment-file behavior as the CLI. Use `--env-file-if-present` or `--env-file` explicitly when a different local environment is required. The global `--env-file` option selects a required file; `--env-file-if-present` selects a file that may be absent in CI. Both are accepted before or after any command. Preview deployment shortcuts select `.env.preview` with the optional form. Shell variables take precedence over file values. `CW_ENV_FILE` is used only when neither CLI option is supplied and remains strict when set. All selected files must be regular, non-symlink files and must not be committed.

The root `cw` npm script remains a thin pass-through to the platform CLI. Common options such as `--env-file-if-present`, `--output-dir` and `--result-file` are parsed centrally by the CLI, so they work consistently with direct `cw` invocations and `npm run cw -- ...` commands. Diagnostics verification is a reader of an existing output directory, so it is not itself captured inside the directory it is checking.

```sh
cw workflow deploy --app idea-garden --profile preview
cw workflow migrate plan --app idea-garden --profile preview
cw validate workspaces
npm test
npm run validate
cw clean
npm run clean
```

See [CLI reference](CLI.md) for every supported command combination.

## GitHub command execution

The `.github/workflows/run-command.yml` trigger routes PR comments and manual dispatch to the retained `run-cw-command.yml` and `run-npm-command.yml` reusable workflows. Each workflow owns its own resolve and execution jobs, source/artifact transfer and reporting lifecycle. Shared composite actions keep common authorization and result reporting generic while dispatching command-family parsing and execution to separate internal modules. CW retains its GitHub Environment, deployment credential mapping and preferred runner; npm remains credential-free and has no GitHub Environment. The trigger workflow owns PR-comment publication.

The GitHub npm command adapter in `.github/actions/run-command/npm.mjs` validates a declared root script, invokes npm without shell interpolation and writes the canonical command-result envelope even when the script fails. There is no parallel root npm-runner module or local `npm run command` wrapper. CW commands remain owned by the CW CLI and its observability diagnostics; npm diagnostics are `not-applicable`, not a CW-specific no-op.

## Named workflows

The deploy workflow's canonical sequence remains:

```text
prepare: test -> build
deploy:  deploy
verify:  live test
all:     prepare -> deploy -> verify
```

Run the full workflow locally or through GitHub with the same command:

```sh
cw workflow deploy --app idea-garden --profile preview
```

Migrations remain explicit plan/apply operations:

```sh
cw workflow migrate plan --app idea-garden --profile preview
cw workflow migrate apply --app idea-garden --profile preview
```

No migration is silently included in deployment.

## Run output and operation journal

Run output is owned by platform-observability and is separate from the application operation journal. Execution commands write to `.output` by default, with `--output-dir` or `CW_OUTPUT_DIR` selecting another workspace-local directory. Read-only registry list/resolve commands and validation plan mode do not create runs unless capture is explicitly requested. Each invocation owns one run with one event stream, one aggregate `result.json`, and a parent/child task hierarchy. Each task owns its status, timing, diagnostic and stdout/stderr artifacts under `tasks/<task-id>/`; output from unrelated checks is never concatenated into a shared command log. Operation lifecycle events are represented in the same task inventory rather than a parallel operations collection. Child CLI processes attach to the parent run ID and path, and only the owning manager finalizes the run. When capture is enabled, storage errors fail the CLI command. The verifier checks task ancestry, task metadata and referenced output files, run results, storage-error inventory and event-stream integrity. The owning run remains active during pre-finalization verification; its manager then reconciles the persisted stream and finalizes it. Output stays on the execution runner rather than uploading the full directory. Output is ignored by Git locally and is not required when capture is disabled.

## Application build output

Application builds keep the deployable files in the declared `dist/` directory. The build integrity manifest is generated at `.creator-workspace/artifact.json`, alongside the application operation journal at `.creator-workspace/operations.jsonl`. Both are generated application metadata and are ignored by Git.

Wrangler owns its `.wrangler/` working directory and creates `.wrangler/tmp/` for per-process temporary files. Wrangler removes its own temporary entries on process exit; the deployment provider also removes the now-empty `tmp/` parent after the command. It leaves a non-empty directory untouched so concurrent Wrangler sessions are not disrupted. The `.wrangler/` ignore rule covers the whole directory tree. Keep `.wrangler` separate from the deployable `dist/` artifact.

## Results and operation journal

Every operation returns a structured result with operation, application ID, profile where applicable, source revision, status, timestamps, data and normalized diagnostics. Use `--json` for compact output or `--result-file` to write a result. Results must never contain credential values.

The CLI appends one JSON object per lifecycle event to `.creator-workspace/operations.jsonl` within the application package. The file is append-only and persists across command runs; each line records an operation ID, operation, application, profile, source revision, status and (on failure) a safe diagnostic. The current CLI writes this journal but does not read it to reconstruct state or trigger retries, so it is an audit trail for manual inspection rather than an automatic recovery engine. It is not rotated or pruned automatically.

The sibling `.creator-workspace/artifact.json` is different: each successful build replaces it with a manifest containing hashes for the built `dist/` files and declared deployment source files. Deployment verifies those hashes and the source revision recorded in the manifest before invoking the provider. `platform-foundation` normalizes the workflow-provided revision (`SOURCE_COMMIT`, falling back to `GITHUB_SHA`) or resolves the Git revision from the selected application's owning repository for local commands. It passes one `sourceCommit` value through the operation context. CLI commands, orchestration, build, deployment, migrations, tests and providers do not read either provenance environment variable. If the selected checkout has no Git metadata, the revision remains null; the revision is optional observability metadata and does not block deployment. Other declared runtime variables and all declared runtime secrets remain mandatory.

## Root project commands

Root npm aliases are thin entry points into the platform CLI: `clean` invokes `cw clean`, `validate` invokes `cw validate workspaces`, and deployment aliases invoke `cw workflow deploy`. The npm-specific result-envelope adapter exists only in `.github/actions/run-command/npm.mjs`, where it is consumed by the GitHub composite action. The `cw command run` lifecycle uses `runSteps` from `@creator-workspace/platform-orchestration` to sequence preparation and execution as child tasks. Diagnostics verification runs before the owning manager finalizes the single shared run. There is no separate lifecycle-summary directory or second output store.

```sh
npm run clean
npm test
npm run validate
npm run deploy:idea-garden
npm run deploy:identity-hub
```

- `npm run clean` delegates to `cw clean`. Application `dist/`, `.wrangler/` and `.creator-workspace/` directories are cleaned by `@creator-workspace/platform-workspaces`; `.output/` is cleaned by `@creator-workspace/platform-observability`. This also deletes each app's local append-only operation journal under `.creator-workspace/`; preserve a copy first if that audit history is needed. It does not remove dependencies, source files, configuration or other package data.
- `npm test` runs root-level implementation and repository-architecture tests directly under `tests/`. Integration tests that exercise the validation CLI use isolated fixture workspaces; they must not invoke full repository package validation, which would run package tests a second time during `npm run validate`.
- `npm run validate` invokes `cw validate workspaces`; platform validation automatically includes the workspace root's `scripts.test`, package test scripts and application checks.
- The `:dry-run` deployment aliases run prepare tests and build, then Wrangler's local `deploy --dry-run` checks. They skip Worker uploads, secret writes, activation and live verification, so they should complete substantially faster than a real deployment.
- Each deployment command invokes `cw workflow deploy` for only the selected app's Preview `prepare -> deploy -> live verify` workflow. The Preview profile and `.env.preview` file are explicit in the corresponding script; `SOURCE_COMMIT` is pinned before execution.
- The Cloudflare provider validates declared runtime secrets before deployment, writes them to a short-lived owner-only JSON file, and passes it to the same `wrangler deploy` command through `--secrets-file`. Wrangler uploads the Worker version and its secrets together, producing one deployment entry. The temporary file is removed after the command, including on failure.
- Deployments do not run migrations. Dependencies must already be installed.
- Direct `cw` validation and workflow commands write their authoritative run artifacts under `.output/runs/`. There is no additional root-level step wrapper or duplicate summary layer.

Copy `.env.sample` to `.env.preview` and replace the placeholders before running these commands.


## Command result and cleanup contracts

The npm adapter accepts a missing structured result when the invoked script intentionally does not
produce one. If a result file is present, it must be a JSON object with an explicit `success` or
`failure` status; malformed, statusless, or unsupported results fail the adapter. Result paths are
resolved relative to the command working directory. CW command adapters remove any previous result
before execution and require a fresh result matching the requested command.

Deployment URLs in command summaries are taken only from the documented deployment result fields,
not arbitrary nested `url` properties.

`cw clean` preserves registry-driven cleanup: it removes generated `dist/` directories at
workspace, package, and application roots, plus application `.wrangler/` and
`.creator-workspace/` metadata and captured command artifacts. Application roots are discovered
from workspace configuration. It preserves source files, configuration, and `node_modules/`.

The command lifecycle validates the underlying CW result before writing its canonical result
envelope; missing, unreadable, malformed, statusless or unsupported results fail the execute task.
Diagnostics verification is a task in the same prepare/execute/diagnostics sequence and runs before
the owning observability manager finalizes. Its outcome is recorded in task events and contributes
to the final run manifest and CLI exit status. The verifier permits the one owning run to remain
active while checking its files and event stream; the manager then performs the single finalization.
