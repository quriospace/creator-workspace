# Platform operations

The package platform is operated through application packages and the `cw` CLI. Application packages
own their build, tests, manifest, deployment declaration and migration declaration. Platform
packages own reusable operation contracts and execution.

## Package boundaries

- **Registry** discovers and validates workspace registrations, the transitive workspace graph, application/package manifests and package dependency relationships. It resolves selectors and supplies discovered records; it does not select validation checks or expand dependent-package validation.
- **Workspaces** materializes registered workspace sources through Git, verifies the resulting graph and prepares each workspace's dependencies independently.
- **Operation packages** implement build, deployment and migration behavior. Platform validation owns validation policy, target coordination, script execution, native live-test execution and aggregate results.
- **Orchestration** sequences named application workflow stages and forwards shared execution context/events. It does not coordinate validation policy or own validation aggregate results; those responsibilities belong to platform-validation.
- **CLI** is the public command adapter. It parses commands, loads environment files, resolves
  applications and dispatches to platform services, including platform-validation.
- **GitHub Actions** selects the source revision and GitHub Environment, checks out the exact caller
  revision, bootstraps the platform CLI and invokes the same CLI used locally.

GitHub Actions owns the command trigger trust boundary and GitHub Environment selection; the CLI and
platform packages own command behavior and credential use. The workflow does not classify commands
or decide which provider secrets are needed. It passes the selected Environment's values to the CLI
execution step. Platform executors restrict the environment exposed to application-owned build scripts, validation
scripts and in-process live-test modules through explicit allowlists. Runtime request composition remains separate
from platform operations.

## Install dependencies

Install dependencies from the repository root before running commands:

```sh
npm install --ignore-scripts --no-audit --no-fund
```

The npm workspace graph links internal packages by package name and declared version. Application
packages do not run monorepo bootstrap scripts from `postinstall`. Deployment, migration and package
validation do not install provider/package dependencies dynamically; they load the dependency graph
already installed by the package manager.

## Local commands and environment

Copy the root `.env.sample` to `.env.preview` and replace every placeholder before running local
Preview operations. The sample documents the variable names shared with the GitHub Development
Environment; it contains no usable credentials. Set both `SUPABASE_URL` and `IDENTITY_PROVIDER_URL`
to the same Supabase project URL: the data provider reads the former, while the Identity Hub Worker
reads the latter.

Platform validation loads live-test modules in-process with a temporarily restricted `process.env`. Because environment variables are process-global, live validation must remain sequential. Do not run concurrent live checks in one process; isolated subprocess execution is the appropriate prerequisite before introducing concurrency.

The CLI loads `.env` by default for operations and validation execution commands that may consume environment
configuration; the read-only `cw validate plan` command and registry-only commands do not load it. The repository-level `npm run validate` runner
is an intentional exception: it supplies an allowlisted test environment and tells its validation
subprocess to skip the default `.env`, so root validation cannot be influenced by local environment
files. Direct `cw validate` continues to load `.env` by default. The global `--env-file` option selects
a required file; `--env-file-if-present` selects a file that may be absent in CI. Both are accepted
before or after any command. Preview deployment shortcuts select `.env.preview` with the optional
form. Shell variables take precedence over file values. `CW_ENV_FILE` is used only when neither CLI
option is supplied and remains strict when set. All selected files must be regular, non-symlink files
and must not be committed.

The root `cw` npm script remains a thin pass-through to the platform CLI. Common options such as
`--env-file-if-present`, `--output-dir` and `--result-file` are parsed centrally by the CLI, so
they work consistently with direct `cw` invocations and `npm run cw -- ...` commands.
Diagnostics verification is a reader of an existing output directory, so it is not itself captured
inside the directory it is checking.

```sh
cw workflow deploy --app idea-garden --profile preview
cw workflow migrate plan --app idea-garden --profile preview
cw validate workspaces
npm test
npm run validate
```

See [CLI reference](CLI.md) for every supported command combination.

## GitHub command execution

The single `.github/workflows/run-command.yml` entry point handles both `issue_comment` and
`workflow_dispatch`. It routes `cw ...` to `run-cw-command.yml` and `npm run ...` to
`run-npm-command.yml`; slash-prefixed aliases are not accepted. Manual dispatch is restricted to
`main`.

PR-comment commands resolve and check out the exact same-repository PR head. The trusted resolver
rejects untrusted commenters and fork PRs before checkout. PR-comment CW execution selects the
Development GitHub Environment; manual CW dispatch from `main` selects Production. Development and
Production remain separate credential boundaries.

The CW reusable workflow separates resolve and execute jobs; the unified entry point owns the comment-only publisher job. Its execution job has
`permissions: {}` and runs the platform-owned `cw command run` lifecycle; configured Environment
credentials are mapped only to the command execution step after Environment protection. PR-controlled
code can access those credentials, so Environment approval is a credential-release boundary, not a
sandbox. The separate npm reusable workflow has no GitHub Environment or deployment credentials,
and its execution job has `permissions: {}`. It accepts only a named script declared in the caller's
root `package.json` and invokes it as `npm run <name>` without a shell.

Neither command workflow injects root tests into a `cw` command. Use `npm run validate` when both
repository-root integration tests and complete workspace validation are required. There are no automatic
package-validation triggers. If the PR head advances during a command, the report records that fact
alongside the starting SHA; it does not fail, cancel or retry solely because the PR head changed.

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

Run output is an optional observability layer, separate from the operation journal. Set
`CW_OUTPUT_DIR=.output` or pass the global `--output-dir .output` to commands that produce operational runs to capture
the command and its internal operations. The output manager writes a run manifest, ordered events, command-level logs/results,
per-operation logs/events/results, and explicitly registered artifacts. When capture is enabled,
storage errors fail the CLI command. The GitHub command lifecycle requires an empty manifest
storage-error list and an event count matching the persisted JSONL stream before uploading the
output artifact. It does not download the artifact again for a redundant digest comparison. Output is
ignored by Git locally and is not required when capture is disabled.

## Application build output

Application builds keep the deployable files in the declared `dist/` directory. The build integrity
manifest is generated at `.creator-workspace/artifact.json`, alongside the application operation
journal at `.creator-workspace/operations.jsonl`. Both are generated application metadata and are
ignored by Git.

Wrangler owns its `.wrangler/` working directory and creates `.wrangler/tmp/` for per-process
temporary files. Wrangler removes its own temporary entries on process exit; the deployment provider
also removes the now-empty `tmp/` parent after the command. It leaves a non-empty directory
untouched so concurrent Wrangler sessions are not disrupted. The `.wrangler/` ignore rule covers the
whole directory tree. Keep `.wrangler` separate from the deployable `dist/` artifact.

## Results and operation journal

Every operation returns a structured result with operation, application ID, profile where
applicable, source revision, status, timestamps, data and normalized diagnostics. Use `--json` for
compact output or `--result-file` to write a result. Results must never contain credential values.

The CLI appends one JSON object per lifecycle event to `.creator-workspace/operations.jsonl` within
the application package. The file is append-only and persists across command runs; each line records
an operation ID, operation, application, profile, source revision, status and (on failure) a safe
diagnostic. The current CLI writes this journal but does not read it to reconstruct state or trigger
retries, so it is an audit trail for manual inspection rather than an automatic recovery engine. It
is not rotated or pruned automatically.

The sibling `.creator-workspace/artifact.json` is different: each successful build replaces it with
a manifest containing hashes for the built `dist/` files and declared deployment source files.
Deployment verifies those hashes and the source revision recorded in the manifest before invoking the
provider. `platform-foundation` normalizes the workflow-provided revision (`SOURCE_COMMIT`, falling back
to `GITHUB_SHA`) or resolves the Git revision from the selected application's owning repository for
local commands. It passes one `sourceCommit` value through the operation context. CLI commands,
orchestration, build, deployment, migrations, tests and providers do not read either provenance
environment variable. If the selected checkout has no Git metadata, the revision remains null; the
revision is optional observability metadata and does not block deployment. Other declared runtime variables and all declared runtime
secrets remain mandatory.

## Root project commands

Root operational scripts are kept directly under `scripts/` without nested helper directories. The
root declares `@creator-workspace/platform-cli` as a workspace dependency; npm exposes the package's
`cw` bin command on the root script PATH. The small root scripts sequence root tests or pin Preview
deployment arguments. The flat `scripts/runner.mjs` retains the useful outer runner
responsibilities: redacted step logs, continue-after-failure behavior, a structured summary, and
inspection of only the CLI observability runs created by the current invocation. The platform CLI
remains responsible for command parsing, operation orchestration, redaction and journaling.

```sh
npm run clean
npm test
npm run validate
npm run deploy:idea-garden
npm run deploy:identity-hub
```

- `npm run clean` removes each app's generated `dist/`, `.wrangler/` and `.creator-workspace/` directories, plus the root `.output/` directory. This also deletes each app's local append-only operation journal under `.creator-workspace/`; preserve a copy first if that audit history is needed. It does not remove dependencies, source files, configuration or other package data.
- `npm test` runs every root-level test directly under `tests/`.
- `npm run validate` runs root tests with a sanitized environment, then invokes the platform's `cw validate workspaces` command.
- The `:dry-run` deployment aliases run prepare tests and build, then Wrangler's local `deploy
  --dry-run` checks. They skip Worker uploads, secret writes, activation and live verification, so
  they should complete substantially faster than a real deployment.
- Each deployment command invokes `cw workflow deploy` for only the selected app's Preview `prepare
  -> deploy -> live verify` workflow. The Preview profile and `.env.preview` file are explicit in
  the corresponding script; `SOURCE_COMMIT` is pinned before execution.
- The Cloudflare provider validates declared runtime secrets before deployment, writes them to a
  short-lived owner-only JSON file, and passes it to the same `wrangler deploy` command through
  `--secrets-file`. Wrangler uploads the Worker version and its secrets together, producing one
  deployment entry. The temporary file is removed after the command, including on failure.
- Deployments do not run migrations. Dependencies must already be installed.
- The runner writes step logs and a combined `summary.json` under `.output/workspace-runs/`, continues to the next top-level check after a failure, and reports actionable references to the CLI's newly created run artifacts
  under `.output/runs/`. CLI observability remains the source of redacted command and operation
  logs.

Copy `.env.sample` to `.env.preview` and replace the placeholders before running these commands.
