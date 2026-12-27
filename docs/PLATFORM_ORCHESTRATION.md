# Validation and workflow orchestration

## Responsibility boundaries

- **Registry** discovers workspaces, ordinary packages and applications, validates their declarations, classifies ownership and resolves selectors.
- **Operation packages** implement build, local/live test, deployment and migration behavior.
- **Validation orchestration** composes package, app and workspace validation, selects declared checks, sequences operations and aggregates per-check results.
- **Workflow orchestration** coordinates named end-to-end workflows such as deploy and migration.
- **CLI** parses commands, loads environment files and delegates to registry/orchestration/operation packages.
- **GitHub Actions** selects the exact source revision and GitHub Environment, installs dependencies and invokes the CLI. It does not duplicate validation or operation logic.

Git/GitHub is not a platform package. Registry and orchestration do not inspect branches, commits, PRs, actors or GitHub events.

## Validation scopes

`cw validate packages` discovers ordinary npm packages in the selected workspace. Package manifest checks are automatic; package-owned scripts are optional declarations. Application packages are classified by `creatorWorkspaceApp` and are validated through the app scope, not as ordinary packages.

`cw validate apps` discovers apps through the same application registry used by operations. It validates app contracts and executes the contract-owned local test and build operations. Additional app-owned checks reference scripts in the app's `package.json`.

`cw validate workspaces` validates every registered workspace contract and composes package and app validation for each selected workspace. With no `--workspace` selector it traverses all registered workspaces; with a selector it validates only that workspace.

The flat `creatorWorkspaceValidation.checks` declaration uses `id`, `script`, `required` and optional `tags`. The platform does not need a script kind or repeated scope field. Required checks always run; non-required checks require a matching tag or `--all`. The package/app registry owner establishes the check's scope.

`cw validate plan` uses the same discovery and selection rules without executing scripts or operations. Validation execution continues independent checks after failures and aggregates passed/failed outcomes.

## Explicit app checks

Application manifests already own their build and local test commands through `creatorWorkspaceApp`; those run automatically in app validation. Optional scripts can expose browser tests, live tests and deployment dry runs. Live/deployment checks are not required and are never run by default. They require explicit tags or `--all`, and their underlying platform commands retain their existing profile, HTTPS, credential and dry-run safeguards.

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

