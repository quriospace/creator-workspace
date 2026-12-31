# Application registry and workflow orchestration

## Responsibility boundaries

- **Application registry** discovers contract-v2 applications, validates their manifests and resolves IDs or paths. It does not execute operations.
- **Package registry** discovers package manifests, validates declared validation groups and resolves dependency edges by package name.
- **Operation packages** implement build, local/live test, deployment or migration behavior and publish `operation.started`, `operation.completed` or `operation.failed` lifecycle events. Failure-event delivery is best-effort and never replaces the original operation exception.
- **Workflow orchestration** coordinates named end-to-end workflows and package validation. It owns operation order, stage names and aggregate results.
- **CLI** is the public command adapter. It loads the environment, parses commands, resolves applications and dispatches to operation packages or orchestration.
- **GitHub Actions** selects a revision and a GitHub Environment, installs the workspace dependency graph and invokes the CLI. It does not duplicate CLI logic.

Git/GitHub is not a platform package. Registry and orchestration do not inspect branches, commits, PRs, actors or GitHub events.

## Repository-level tests

Repository-owned integration and workflow contract tests are run by the root `npm test` script. The platform CLI validates package declarations and package-owned checks through `cw validate packages`; there is no separate repository-validation CLI command.

## Package validation

Package validation is exposed as `cw validate packages`. The registry discovers package manifests, validates owner-declared named groups and resolves internal dependency edges by package name. By default, orchestration selects every discovered package. A `--package` target selects that package and its transitive dependents unless `--skip-dependents` is supplied, then executes the requested scripts. The package manager installs dependencies before validation; validation does not install packages.

Every package must explicitly declare its validation metadata; the registry does not infer checks from npm scripts. The `must` group must be non-empty. `browser` is conventional and optional. Additional names are supported. `all` is derived as a deduplicated union of every declared group and cannot be declared in a manifest.

## Named end-to-end workflows

The deploy workflow owns this canonical sequence:

```text
prepare: test -> build
deploy:  deploy
verify:  live test
all:     prepare -> deploy -> verify
```

The same command runs locally and through GitHub:

```sh
cw workflow deploy --app idea-garden --profile preview
```

Migration is a separate operation family with explicit source validation, ledger status, read-only planning and apply:

```sh
cw workflow migrate validate --app idea-garden
cw workflow migrate status --app idea-garden
cw workflow migrate plan --app idea-garden
cw workflow migrate apply --app idea-garden
```

The migration engine is independent of deployment profiles and GitHub. The caller supplies the connection environment variable declared by the application. GitHub Environment selection and credential policy remain adapter responsibilities; source validation requires no database connection, and apply is never implicit.

## GitHub command adapter

The only workflow entry point for platform commands is `.github/workflows/cw-command.yml`. It supports PR comments and direct workflow dispatches; it has no push or pull-request validation triggers.

- A PR command checks out the exact PR head repository and commit and uses the Development GitHub Environment.
- A direct dispatch from `main` checks out the dispatched main commit and uses Production.
- A direct dispatch from any other branch checks out that exact branch commit and uses Development.

The workflow installs workspace dependencies before execution and passes the selected GitHub Environment's configured values to the CLI execution step. It does not classify commands or decide provider credential requirements. The CLI and operation packages own credential use and subprocess environment isolation; package validation, repository tests, builds and tests use allowlisted environments. The CLI applies `CW_EXECUTION_PROFILE` only to profile-sensitive live-test and deployment operations. Migration commands do not accept or infer deployment profiles; they consume only the application-declared connection variable.

PR comment commands require a repository owner, member or collaborator and a same-repository PR head; fork PRs and untrusted commenters are rejected before checkout. No package validation is implicitly added before a requested command. Development/Production GitHub Environment separation remains the environment boundary, and Production can only be selected by dispatching from `main`.

A PR head change during execution is informational only. The result reports the original checkout SHA and whether the PR head changed; it does not fail or retry solely due to that change.

## Dependency direction

1. Operation packages depend on contracts and their declared providers only.
2. Registry depends on application contracts only.
3. Orchestration coordinates registry and operation packages.
4. CLI depends on registry, orchestration and operation packages.
5. GitHub Actions invokes the CLI but is not imported by platform packages.
6. Runtime remains request-time composition and is not used by platform operations.
7. Browser MCP remains a standalone tool package outside contract-v2 application workflows.
