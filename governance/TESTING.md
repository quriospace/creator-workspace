# Testing and validation

## Explicit validation only

The repository does not run automatic package validation on pull requests or pushes to `main`. There is no `pull_request` or `push` validation trigger. Authors choose when to run checks and which declared package group or package target to execute.

The only platform workflow entry point is `.github/workflows/cw-command.yml`. It runs only for a PR comment beginning with `cw ` or `/cw `, or for an explicit manual `workflow_dispatch`. It executes only the command requested by the author; it does not automatically run package validation before other commands. An explicit `cw validate packages` request also runs the root integration suite before package validation, matching the local `npm run validate` sequence.

See the complete [CLI reference](../docs/CLI.md) and [GitHub workflow policy](GITHUB_WORKFLOW.md).

## Package validation

Every package manifest explicitly declares `creatorWorkspaceValidation.groups`; the registry does not infer checks from npm scripts. Each package must declare a non-empty `must` group.

- Every package is selected by default. Use `--package` to narrow validation.
- `must`: local package tests and builds only. No browser automation, live tests, deployments, database access or outbound verification.
- `browser`: optional browser-specific checks.
- Additional named groups are allowed.
- `all`: derived deduplicated union of every declared group, including browser checks.
- `--contracts-only`: validate package declarations without executing package scripts.

Examples:

```sh
cw validate packages --contracts-only
cw validate packages
cw validate packages --group browser
cw validate packages --group all
cw validate packages --group audit
cw validate packages --package @creator-workspace/platform-registry
```

Package-targeted validation includes transitive dependents by default; `--skip-dependents` disables that expansion. No Git revision comparison is required.

## Install dependencies

Install the declared npm workspace dependency graph once, from the repository root, before running package tests or platform operations:

```sh
npm install --ignore-scripts --no-audit --no-fund
```

Do not install provider dependencies dynamically during deployment, migration or validation operations.

## Root tests

All root-level tests live directly under `tests/`; there are no category subdirectories. Root tests protect the complete workspace: package dependency direction, application runtime dependency graphs, cross-application Preview/Production isolation, public package integration, root command orchestration and GitHub workflow security. They must not duplicate package-internal tests. Tests for CLI parsing and journaling belong to the CLI package; registry selection and validation declaration tests belong to the registry; validation execution belongs to orchestration; and build, deployment, migration and provider mechanics belong to their owning packages. Root operational scripts likewise live directly under `scripts/` without nested helper directories. They use the `cw` executable supplied by the root workspace dependency on `@creator-workspace/platform-cli`. The validation and deployment shortcuts launch the installed `@creator-workspace/platform-cli/bin/cw.mjs` entry point with `process.execPath`, bypassing the npm `.bin` shim.

Run them with:

```sh
npm run clean
npm test
```

The root `clean` command removes generated build/deployment state for every app package (`dist/`, `.wrangler/` and `.creator-workspace/`) and the root `.output/` directory. It leaves source, configuration, dependencies and unrelated files untouched.

The root GitHub-workflow test drives the real CLI `command prepare` and `command execute` entry points for package-contract validation, then passes the result through the command reporter and performs a local artifact copy plus post-copy diagnostics digest comparison. It also tests the shared scripts/run-root-tests.mjs selector used by both local validation and the GitHub workflow, including exact command matching and Windows command invocation. The workflow contract test asserts artifact-ID download wiring; the local copy test verifies content integrity but does not emulate GitHub's artifact service. Actual workflow action behavior must be checked with a branch-scoped workflow run. The root validate command runs the shared root-test runner first with a sanitized environment, then runs cw validate packages (all packages, must group). The root `package.json` script owns the default `--env-file` and `--output-dir` options for validation and both Preview deployment shortcuts; command-line values after `--` override those defaults. Each deployment shortcut also has a `:dry-run` alias. The root runner records redacted step logs and a summary under `.output/workspace-runs/`, and reports only the manifest, command result, command logs and event stream from new CLI observability runs under `.output/runs/`. Package-owned tests remain under each package's `tests/` directory and are selected through each package's `creatorWorkspaceValidation` declaration.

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
```

The registry package's validation tests include package distribution contract checks: package-root imports, public export targets, package metadata, package documentation and packability. A successful local command is not a substitute for checking the exact GitHub Actions run if the author explicitly requested a GitHub run.

## Live and browser tests

Live tests run against a deployed HTTPS application without deployment credentials. The platform testing package resolves `<APPLICATION_ID>_APP_BASE_URL` (for example, `IDEA_GARDEN_APP_BASE_URL` or `IDENTITY_HUB_APP_BASE_URL`) and retains `APP_BASE_URL` as a compatibility fallback. Browser tests remain application-owned and should run only against isolated test/Preview resources. See [Playwright guidance](PLAYWRIGHT.md).
