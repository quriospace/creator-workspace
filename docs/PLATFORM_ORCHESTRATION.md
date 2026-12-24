# Application registry and workflow orchestration

## Responsibility boundaries

- **Application registry** discovers contract-v2 applications, validates their manifests and resolves IDs or paths. It does not execute operations.
- **Tool registry** discovers explicitly registered developer tools under `packages/tools`, validates `creatorWorkspaceTool` lifecycle declarations and resolves stable tool IDs. Tools are not applications and do not implement the application contract.
- **Package registry** discovers package manifests, validates declared validation groups and resolves dependency edges by package name.
- **Operation packages** implement build, local/live test, deployment or migration behavior and publish `operation.started`, `operation.completed` or `operation.failed` lifecycle events. Failure-event delivery is best-effort and never replaces the original operation exception.
- **Workflow orchestration** coordinates named application workflows, developer-tool lifecycle scripts and package validation. It owns execution order, lifecycle events and aggregate results; tool-specific behavior remains in the owning tool package.
- **CLI** is the public command adapter. It loads the environment, parses commands, resolves applications or tools and dispatches to operation packages or orchestration.
- **GitHub Actions** selects a revision and a GitHub Environment, installs the workspace dependency graph and invokes the CLI. It does not duplicate CLI logic.

Git/GitHub is not a platform package. Registry and orchestration do not inspect branches, commits, PRs, actors or GitHub events.

## Repository-level tests

Repository-owned integration and workflow contract tests are run by the root `npm test` script. The platform CLI validates package declarations and package-owned checks through `cw validate packages`; there is no separate repository-validation CLI command.

## Package validation

Package validation is exposed as `cw validate packages`. The registry discovers package manifests, validates owner-declared named groups and resolves internal dependency edges by package name. By default, orchestration selects every discovered package. A `--package` target selects that package and its transitive dependents unless `--skip-dependents` is supplied, then executes the requested scripts. The root package manager installs the workspace dependency graph before validation. A package may explicitly declare `creatorWorkspaceTool.setupScript` for isolated tool dependencies; validation runs that package-owned setup script with a sanitized environment before its declared checks. No other package dependencies are installed recursively.

Every package must explicitly declare its validation metadata; the registry does not infer checks from npm scripts. The `must` group must be non-empty. `browser` is conventional and optional. Additional names are supported. `all` is derived as a deduplicated union of every declared group and cannot be declared in a manifest.

## Developer tool lifecycle

A developer tool remains an independently owned package, outside contract-v2 application discovery and application deployment workflows. Its `creatorWorkspaceTool` declaration identifies its stable ID, optional dependency setup script, supported deployment profiles, preparation scripts, deployment/verification scripts and cleanup script. The tool registry validates the declaration; orchestration invokes the declared scripts through the shared cross-platform command runner with an explicit environment allowlist. Cloudflare API calls, OAuth/KV resource handling, Worker configuration and browser security policy remain inside `packages/tools/browser-mcp`.

The public command surface is:

```sh
cw tools list
cw tools deploy --tool browser-mcp --profile preview
cw tools cleanup --tool browser-mcp --pull-request 42
```

Browser MCP's deploy command runs dependency setup, tests, build, deploy and smoke verification. A PR number in `CW_PULL_REQUEST_NUMBER` selects an isolated PR Worker and OAuth KV namespace under the Preview profile. Without a PR number, Preview targets the shared Development service and Production targets a separate Production Worker/KV namespace. The generic command workflow supplies `CW_PULL_REQUEST_NUMBER` for PR comments and selects `CW_EXECUTION_PROFILE` from the GitHub Environment. PR cleanup is explicit through `cw tools cleanup`; no PR-close event or tool-specific workflow logic is used.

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

The only workflow entry point for platform commands is `.github/workflows/cw-command.yml`. It supports PR comments and direct workflow dispatches; it has no push or pull-request validation triggers.

- A PR command checks out the exact PR head repository and commit and uses the Development GitHub Environment.
- A direct dispatch from `main` checks out the dispatched main commit and uses Production.
- A direct dispatch from any other branch checks out that exact branch commit and uses Development.

The workflow installs workspace dependencies before execution and passes the selected GitHub Environment's configured values to the CLI execution step. It does not classify commands or decide provider credential requirements. The CLI and operation packages own credential use and subprocess environment isolation; package validation, repository tests, builds and tests use allowlisted environments. The CLI selects the operation profile from `CW_EXECUTION_PROFILE` and rejects conflicting explicit profiles.

PR comment commands require a repository owner, member or collaborator and a same-repository PR head; fork PRs and untrusted commenters are rejected before checkout. No package validation is implicitly added before a requested command. Development/Production GitHub Environment separation remains the environment boundary, and Production can only be selected by dispatching from `main`.

A PR head change during execution is informational only. The result reports the original checkout SHA and whether the PR head changed; it does not fail or retry solely due to that change.

## Dependency direction

1. Operation packages depend on contracts and their declared providers only.
2. Registry depends on application contracts only.
3. Orchestration coordinates registry and operation packages.
4. CLI depends on registry, orchestration and operation packages.
5. GitHub Actions invokes the CLI but is not imported by platform packages.
6. Runtime remains request-time composition and is not used by platform operations.
7. Developer tools remain standalone packages outside contract-v2 application workflows; their lifecycle is resolved through the tool registry and executed by platform orchestration.
