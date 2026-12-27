# Testing and validation

## Canonical workspace validation

Run from the primary workspace root:

```sh
npm test
npm run validate:workspace
```

The root `scripts/validate.mjs` runs root integration/architecture tests, then invokes `cw validate workspaces`. The platform registry discovers and validates registered workspaces, packages and apps. The platform runner aggregates individual check outcomes. The root runner continues to the platform command even when root tests fail and writes redacted logs, one JSON summary and one Markdown report under `.output/workspace-runs/`.

## Validation scopes

- `cw validate packages` validates package manifests and executes declared checks for every ordinary package in the current workspace.
- `cw validate apps` validates every app contract, runs the inferred `scripts.test` unit-test check, builds the app and then runs selected optional app checks.
- `cw validate workspaces` validates all registered workspace contracts and composes package and app validation across the workspace graph.
- `cw validate plan` displays the same discovery and selection plan without executing checks.

For package and app scopes, omission of `--package` or `--app` means all matching entities in the current workspace. Use `--workspace` to target another registered workspace. For workspace scope, omission of `--workspace` means all registered workspaces.

Examples:

```sh
cw validate packages --package @creator-workspace/platform-registry
cw validate packages --package @creator-workspace/platform-registry --include-dependents
cw validate apps --app idea-garden
cw validate workspaces --workspace creator-workspace-kit
cw validate plan --scope apps --tag live,preview
```

Package targeting selects only the requested package by default; `--include-dependents` explicitly expands selection to transitive dependents. Workspace, package and app resolution is owned by the platform registry and shared with the operational CLI.

## Declared checks

Packages and applications may declare optional checks in their own `package.json`:

```json
{
  "creatorWorkspaceValidation": {
    "checks": [
      { "id": "unit-tests", "script": "test", "required": true },
      { "id": "browser-tests", "script": "test:browser", "required": false, "tags": ["browser"] }
    ]
  }
}
```

A check references a script declared in that same manifest. The owner decides how the script runs; the platform executes it, captures output and aggregates the result. No `kind` or category is needed. Registry ownership determines whether a declaration belongs to a package or app. A required `unit-tests` check is inferred automatically whenever `scripts.test` exists; do not repeat that declaration in `creatorWorkspaceValidation.checks`.

- Required checks always run.
- Non-required checks run only when a matching `--tag` is selected or `--all` is supplied.
- Tags are ordinary labels such as `browser`, `security`, `live`, `deployment`, `preview` and `production`.
- Required checks still run when tags are selected.
- Entities do not need to opt in to contract validation. Package manifests, application contracts and workspace contracts are validated automatically in their respective scopes.

Application unit tests use the same inferred `scripts.test` check as packages. `creatorWorkspaceApp.tests` declares only profile-specific live-test entry points; the app build remains an automatic contract operation. Application-owned optional checks can expose live tests and deployment dry runs as tagged scripts.

```sh
cw validate apps --app idea-garden --tag live,preview
cw validate apps --app idea-garden --tag deployment,preview
cw validate workspaces --tag live,preview
cw validate workspaces --all
```

Live tests require a deployed HTTPS URL and a supported profile. Deployment dry runs may require provider configuration and credentials. These checks are non-required and are never included in default validation. `--all` deliberately includes every declared check, including live and deployment checks; use it only when those external prerequisites are intended.

The validation runner continues independent checks after a failure and records passed/failed results in one aggregate report. It does not turn a failed prerequisite into a pass.

## Explicit validation only

The repository does not run automatic validation on pull requests or pushes to `main`. The GitHub command workflow executes the requested `cw` command and does not inject repository-root tests. The root `npm run validate:workspace` is the explicit entry point for root tests plus complete workspace validation.

The repository entry point is `.github/workflows/run-command.yml`. PR comments accept the documented `cw ...` and `npm run ...` command prefixes; manual dispatch uses the same command syntax. Workflow permissions, environment selection and credential boundaries remain defined by the GitHub workflow policy.

## Install dependencies

Install the declared npm workspace dependency graph once, from the repository root:

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

Do not install provider dependencies dynamically during deployment, migration or validation operations.

## Test ownership

- Root integration, architecture and GitHub workflow contract tests live directly under `tests/`.
- Registry discovery, selectors and declaration validation belong to `packages/platform/registry/tests`.
- Validation execution and aggregation belong to `packages/platform/orchestration/tests`.
- CLI parsing, output and command integration belong to `packages/platform/cli/tests`.
- Build, local/live test, deployment, migration and provider mechanics belong to their owning packages.
- Applications own product tests, fixtures and live-test assertions.

Run focused tests before the root suite:

```sh
npm test --prefix packages/platform/registry
npm test --prefix packages/platform/orchestration
npm test --prefix packages/platform/cli
npm test
```

A local test result is not a substitute for checking the exact GitHub Actions run when a GitHub run is requested.

## Deployment and migrations

Live tests and deploy dry runs are available through tagged app-owned checks. Real deployment and migration apply remain explicit operational commands. The canonical deploy workflow runs local tests, builds, deploys and then performs live verification; a dry-run workflow does not upload or activate a deployment. Migration planning is read-only; applying migrations requires explicit intent.

