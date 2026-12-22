# Platform operations

The package platform is operated through application packages and the `cw` CLI. Application packages own their build, tests, manifest, deployment declaration and migration declaration. Platform packages own reusable operation contracts and execution.

## Package boundaries

- **Registry** discovers and validates application/package manifests, resolves application selectors and derives local package dependency relationships.
- **Operation packages** implement build, test, live-test, deployment and migration behavior.
- **Orchestration** coordinates named application workflows and package validation. It owns canonical operation order and aggregate results.
- **CLI** is the public command adapter. It parses commands, loads environment files, resolves applications and dispatches to operation packages.

GitHub Actions is an execution adapter, not a second command or security implementation. It selects the source revision and GitHub Environment, makes that environment's variables and secrets available, and invokes the same CLI used locally.

## Local commands and environment

The CLI loads `.env` by default or a selected file with `--env-file`. Shell variables take precedence over file values. Environment files must be regular, non-symlink files and must not be committed.

```sh
cw workflow deploy --app idea-garden --profile preview
cw workflow migrate plan --app idea-garden --profile preview
cw validate packages --variant must
```

All loaded values are available to the CLI. The CLI and operation/provider implementations decide which values each operation consumes; workflows do not maintain a parallel per-operation credential-routing table.

## GitHub command execution

The single `.github/workflows/cw-command.yml` workflow accepts commands in two ways:

- **PR command:** comment on a PR with `cw ...` or `/cw ...`. The workflow checks out the exact PR head repository and SHA and selects the Development GitHub Environment.
- **Direct run:** dispatch **Run cw command** from any branch with a `cw ...` command. A run dispatched from `main` selects Production and checks out that exact main revision. A run dispatched from any other branch selects Development and checks out that exact branch revision.

There are no workflow-side PR authorization, validation, freshness or command-specific security gates. GitHub Environment separation is the security boundary: Development receives isolated non-production values; Production is available only to a run dispatched from `main` and remains subject to the repository's Production Environment settings.

The workflow passes the selected environment's configured values to the CLI and delegates command parsing, application resolution, dependency selection, validation, deployment, migration and result generation to `cw`. It does not reinterpret commands or implement operation stages.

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

## Results and operation journal

Every operation returns a structured result with operation, application ID, profile where applicable, source revision, status, timestamps, data and normalized diagnostics. Use `--json` for compact output or `--result-file` to write a result. Results must never contain credential values.

The CLI writes append-only lifecycle events to `.creator-workspace/operations.jsonl` within the application package. This is an audit/recovery record, not an automatic retry engine. Inspect the last event and confirm an operation is safe to repeat before retrying.
