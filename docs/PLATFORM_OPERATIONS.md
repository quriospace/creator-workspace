# Platform operations

The package platform is operated through application packages and the `cw` CLI. Application packages own their build, tests, manifest, deployment declaration and migration declaration. Platform packages own reusable operation contracts and execution.

## Package boundaries

- **Registry** discovers and validates application/package manifests, resolves application selectors and derives package dependency relationships by package name.
- **Operation packages** implement build, test, live-test, deployment and migration behavior.
- **Orchestration** coordinates named application workflows and package validation. It owns canonical operation order and aggregate results.
- **CLI** is the public command adapter. It parses commands, loads environment files, resolves applications and dispatches to operation packages.
- **GitHub Actions** selects the source revision and GitHub Environment, checks out the exact revision, installs the workspace dependency graph and invokes the same CLI used locally.

GitHub Actions owns the command trigger trust boundary and GitHub Environment selection; the CLI and platform packages own command behavior and credential use. The workflow does not classify commands or decide which provider secrets are needed. It passes the selected Environment's values to the CLI execution step. Operation packages keep secrets out of application-owned build, validation and test subprocesses through explicit environment allowlists. Runtime request composition remains separate from platform operations.

## Install dependencies

Install dependencies from the repository root before running commands:

```sh
npm install --ignore-scripts --no-audit --no-fund
```

The npm workspace graph links internal packages by package name and declared version. Application packages do not run monorepo bootstrap scripts from `postinstall`. Deployment, migration and package validation do not install provider/package dependencies dynamically; they load the dependency graph already installed by the package manager.

## Local commands and environment

Copy the root `.env.sample` to `.env` and replace every placeholder before running local Preview operations. The sample documents the variable names shared with the GitHub Development Environment; it contains no usable credentials. Set both `SUPABASE_URL` and `IDENTITY_PROVIDER_URL` to the same Supabase project URL: the data provider reads the former, while the Identity Hub Worker reads the latter.

The CLI loads `.env` by default or a selected file with `--env-file`. Shell variables take precedence over file values. Environment files must be regular, non-symlink files and must not be committed.

```sh
cw workflow deploy --app idea-garden --profile preview
cw workflow migrate plan --app idea-garden --profile preview
cw validate packages --group must
npm run test:repo
```

See [CLI reference](CLI.md) for every supported command combination.

## GitHub command execution

The single `.github/workflows/cw-command.yml` workflow accepts commands in two ways:

- **PR command:** comment on a PR with `cw ...` or `/cw ...`. The workflow checks out the exact PR head repository and SHA and selects the Development GitHub Environment.
- **Direct run:** dispatch **Run cw command** from any branch with a `cw ...` command. A run dispatched from `main` selects Production and checks out that exact main revision. A run dispatched from any other branch selects Development and checks out that exact branch revision.

There are no automatic validation triggers. PR comment commands are accepted only from repository owners, members or collaborators and only for same-repository PRs; fork PRs and untrusted commenters are rejected before checkout. Development and Production GitHub Environments remain separate.

The workflow passes configured Environment secrets only to the CLI execution step; dependency installation and command preparation receive none. The workflow does not infer command requirements. The CLI and operation packages decide which providers use credentials and ensure application-owned validation, build and test subprocesses receive only allowlisted environment values. Live-test modules also run with a sanitized process environment.

If the PR head advances during a command, the workflow reports that fact alongside the starting SHA. It does not fail, cancel or retry solely because the PR head changed.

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

Run output is an optional observability layer, separate from the operation journal. Set `CW_OUTPUT_DIR=.output` or pass `--output-dir .output` to capture the command and its internal operations. The output manager writes a run manifest, ordered events, command-level logs/results, per-operation logs/events/results, and explicitly registered artifacts. The GitHub command workflow uploads this directory as an Actions artifact. Output is ignored by Git locally and is not required for command execution.

## Application build output

Application builds keep the deployable files in the declared `dist/` directory. The build integrity manifest is generated at `.creator-workspace/artifact.json`, alongside the application operation journal at `.creator-workspace/operations.jsonl`. Both are generated workspace metadata and are ignored by Git; the former root-level `.creator-workspace-artifact.json` name is retained in `.gitignore` only to ignore stale files from older builds.

Wrangler owns its `.wrangler/` working directory, including transient `.wrangler/tmp/` files. The existing `**/.wrangler/` ignore rule covers the whole directory tree, so a second rule for `tmp` would be redundant. Keep `.wrangler` separate from the deployable `dist/` artifact.

## Results and operation journal

Every operation returns a structured result with operation, application ID, profile where applicable, source revision, status, timestamps, data and normalized diagnostics. Use `--json` for compact output or `--result-file` to write a result. Results must never contain credential values.

The CLI owns append-only lifecycle events at `.creator-workspace/operations.jsonl` within the application package. This is an audit/recovery record, not an automatic retry engine. Inspect the last event and confirm an operation is safe to repeat before retrying.

## Repository-level commands

The root scripts in `scripts/` are local feedback-loop conveniences. They are not platform packages and do not add behavior to the `cw` CLI.

```sh
npm run validate:repo
npm run deploy:idea-garden
npm run deploy:identity-hub
```

`validate:repo` runs `npm run test:repo` followed by `cw validate packages --all-packages`. The per-app deployment scripts each run only the selected application's canonical Preview `prepare -> deploy -> live verify` workflow. They do not install dependencies, run the other app, or run migrations. They pin the current source revision and refuse a Production execution profile.

Each invocation writes a wrapper summary and its own stdout/stderr logs under `<CW_OUTPUT_DIR>/repository-runs/`. It snapshots the observability run directory before each CLI command, then reports only newly created run folders. The report links the manifest (overall status and operation inventory), `events.jsonl` (chronological events), `command/result.json` (aggregate result), and operation result/event/stdout/stderr files. On failure it stops at the first failed step and records the diagnostic and exact log paths for sharing with a ChatGPT session.

The root commands read `.env` by default; the npm scripts pin that file in `package.json`, so no `--env-file` argument is needed for normal use. To select another file, pass it through npm, for example `npm run deploy:idea-garden -- --env-file .env.preview`. The default output directory is `.output`; set `CW_OUTPUT_DIR` in `.env` or pass `--output-dir`. Dependencies must already be installed. Use `npm ci --ignore-scripts --no-audit --no-fund` separately when the workspace dependency graph needs refreshing.
