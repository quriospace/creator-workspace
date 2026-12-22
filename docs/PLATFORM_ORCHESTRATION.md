# Application registry and workflow orchestration

## Responsibility boundaries

- **Application registry** discovers contract-v2 applications, validates their manifests and resolves IDs or paths. It does not execute operations.
- **Operation packages** implement build, local/live test, deployment or migration behavior.
- **Workflow orchestration** coordinates named end-to-end workflows and package validation. It owns operation order, stage names, lifecycle events and aggregate results.
- **CLI** is the public command adapter. It loads the environment, parses commands, resolves applications and dispatches to operation packages or orchestration.
- **GitHub Actions** selects a revision and a GitHub Environment, exposes that environment's values, then invokes the CLI. It does not duplicate CLI logic.

Git/GitHub is not a platform package. Registry and orchestration do not inspect branches, commits, PRs, actors or GitHub events.

## Package validation

Package validation is exposed as `cw validate packages`. The registry discovers package manifests, validates owner-declared checks, resolves local `file:` dependency edges and selects affected packages plus dependents. Orchestration installs and executes the selected packages' declared scripts. The `all` tier is derived as the deduplicated union of declared groups.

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

Migration is separate and always requires explicit plan or apply intent:

```sh
cw workflow migrate plan --app idea-garden --profile preview
cw workflow migrate apply --app idea-garden --profile preview
```

## GitHub command adapter

The only workflow entry point for platform commands is `.github/workflows/cw-command.yml`. It supports PR comments and direct workflow dispatches.

- A PR command checks out the exact PR head repository and commit and uses the Development GitHub Environment.
- A direct dispatch from `main` checks out the dispatched main commit and uses Production.
- A direct dispatch from any other branch checks out that exact branch commit and uses Development.

The workflow supplies the selected environment's variables and secrets to the CLI. The CLI loads and interprets them and determines which values each operation/provider consumes. Local execution follows the same model through `.env` or `--env-file`, with shell environment values taking precedence.

No PR authorization, validation, freshness or command-specific security rules are implemented in the workflow. Development/Production GitHub Environment separation is the security boundary. Production can only be selected by dispatching from `main`.

A PR head change during execution is informational only. The result reports the original checkout SHA and whether the PR head changed; it does not fail or retry solely due to that change.

## Dependency direction

1. Operation packages depend on contracts and their own providers only.
2. Registry depends on application contracts only.
3. Orchestration depends on registry and operation packages.
4. CLI depends on registry, orchestration and operation packages.
5. GitHub Actions invokes the CLI but is not imported by platform packages.
6. Browser MCP remains a standalone tool package outside contract-v2 application workflows.
