# Testing and validation

## Explicit validation only

The repository does not run automatic package validation on pull requests or pushes to `main`. There is no `pull_request` or `push` validation trigger. Authors choose when to run checks and which package group or scope to execute.

The only platform workflow entry point is `.github/workflows/cw-command.yml`. It runs only for a PR comment beginning with `cw ` or `/cw `, or for an explicit manual `workflow_dispatch`. It executes only the command requested by the author; it does not automatically run package validation before other commands.

See the complete [CLI reference](../docs/CLI.md) and [GitHub workflow policy](GITHUB_WORKFLOW.md).

## Package validation

Every package manifest must explicitly declare `creatorWorkspaceValidation` with a `watch` array and named `groups`; the registry does not infer checks from npm scripts. Each package must declare a non-empty `must` group. The registry validates declarations and resolves package dependencies by package name. The package manager installs the workspace dependency graph before operations; validation itself does not install dependencies.

- `must`: required package checks.
- `browser`: conventional browser-specific checks, optional.
- Additional named groups are allowed and can be selected with `--group <name>`.
- `all`: derived deduplicated union of every declared group; it must not be declared in a manifest.
- `--contracts-only`: validate package declarations without executing package scripts.

Examples:

```sh
cw validate packages --contracts-only
cw validate packages --group must
cw validate packages --group browser
cw validate packages --group all
cw validate packages --group audit
cw validate packages --package @creator-workspace/platform-registry
cw validate packages --scope changed --base <base-sha> --head <head-sha>
cw validate packages --scope changed --base <base-sha> --head <head-sha> --group must
```

Changed-scope validation requires exact base and head revisions. Unknown paths select all packages; an unavailable comparison fails closed rather than silently skipping tests. Changed packages and transitive dependents are selected by default.

## Install dependencies

Install the declared npm workspace dependency graph once, from the repository root, before running package tests or platform operations:

```sh
npm install --ignore-scripts --no-audit --no-fund
```

Do not install provider dependencies dynamically during deployment, migration or validation operations.

## Repository integration and GitHub policy tests

Root `tests/github/` contains only assertions about GitHub workflow triggers, revision selection and environment policy. Cross-package behavior, architecture assertions and local repository-command contracts live in `tests/integration/`. Package-owned tests stay under their owning package; registry validation-selection tests live in `packages/platform/registry/tests/`. The local repository commands' root-level contracts are covered by `tests/integration/repository-commands.test.mjs`; it verifies independent script ownership, Preview-only deployment, output inspection and safety constraints without executing deployments.

## Application tests

Applications own their test scripts and fixtures. The platform executes those declarations; it does not duplicate application tests in platform packages.

```sh
npm test --prefix packages/apps/idea-garden
npm test --prefix packages/apps/identity-hub
```

## Package and platform tests

```sh
npm test --prefix packages/platform/registry
npm test --prefix packages/platform/orchestration
npm test --prefix packages/platform/cli
node --test tests/github/*.test.mjs tests/integration/*.test.mjs
npm test --workspace @creator-workspace/platform-registry
```

The registry package's validation tests include package distribution contract checks: package-root imports, public export targets, package metadata, package documentation and packability. A successful local command is not a substitute for checking the exact GitHub Actions run if the author explicitly requested a GitHub run.

## Live and browser tests

Live tests run against a deployed HTTPS application without deployment credentials. The platform testing package resolves `<APPLICATION_ID>_APP_BASE_URL` (for example, `IDEA_GARDEN_APP_BASE_URL` or `IDENTITY_HUB_APP_BASE_URL`) and retains `APP_BASE_URL` as a compatibility fallback. Browser tests remain application-owned and should run only against isolated test/Preview resources. See [Playwright guidance](PLAYWRIGHT.md).
