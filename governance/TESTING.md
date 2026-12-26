# Testing and validation

## One-command integrity check

Run the complete repository integrity suite from the root:

```sh
npm run integrity
```

The runner composes npm dependency-resolution and root/package-contract tests with CW package-contract validation, every declared validation group, application tests and builds. It also runs each registered application's Preview deployment dry run through its existing npm shortcut and creates a read-only migration plan for applications that declare migrations.

Checks are registered in scripts/integrity.mjs. A check has a stable ID, label, category, command and arguments. Add future checks to the core registry, or inject a repository-local plugin module:

```sh
npm run integrity -- --plugin ./scripts/my-integrity-checks.mjs
```

A plugin exports checks (or a default array) of check descriptors. The runner validates IDs and command shapes, continues after individual failures, and writes a terminal summary plus Markdown and JSON reports under .output/workspace-runs/integrity-*/. Each check's logs and any CW observability runs are linked from the summary. Exit status is non-zero for failures or blocked required checks.

Preview deployment dry runs require the existing .env.preview configuration, including the declared runtime bindings and Cloudflare credentials. Migration planning requires a reachable Preview DATA_DATABASE_URL; it takes a database advisory lock and reads the migration ledger but does not create schemas, apply migrations or modify application data. If these prerequisites are absent, the checks are reported as blocked rather than silently omitted. The suite never performs a real deployment or migration apply.

## Explicit validation only

The repository does not run automatic package validation on pull requests or pushes to `main`. There is no `pull_request` or `push` validation trigger. Authors choose when to run checks and which declared package group or package target to execute.

The repository entry point is `.github/workflows/run-command.yml`. It handles both `issue_comment` and `workflow_dispatch`, routing `cw ...` to `run-cw-command.yml` and `npm run ...` to `run-npm-command.yml`. PR comments accept only those exact command prefixes; manual dispatch is restricted to `main` and uses one `command` input with the same syntax. Slash-prefixed aliases and the shorter `npm <script>` form are not supported. The reusable `run-cw-command.yml` executes only the requested `cw` command and does not inject repository-root tests. The separate `run-npm-command.yml` accepts `npm run <name>` only when `<name>` is declared in the root `package.json`; it does not accept shell commands or arbitrary npm arguments. Command-call jobs receive `contents: read` and `pull-requests: read` for the shared resolver. Separate PR-comment publisher jobs receive `pull-requests: write`; manual-dispatch jobs receive no write permission and do not start a publisher. The npm execution job has no GitHub token permissions, Environment or deployment credentials. Run `npm test` locally for root integration tests, `cw validate packages` for package validation, and `npm run validate` when both are wanted. From the repository root, every public CLI command is also available through `npm run cw -- <command> ...` and the `cw:apps`, `cw:validate`, `cw:build`, `cw:test`, `cw:test:live`, `cw:deploy`, `cw:migrate` and `cw:workflow` command shortcuts.

See the complete [CLI reference](../docs/CLI.md) and [GitHub workflow policy](../docs/GITHUB_WORKFLOWS.md).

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

The root GitHub-workflow tests exercise the CLI command lifecycle and shared report creation/publishing contract. They verify the pre-upload diagnostics contract, separate diagnostic/upload outcomes from command success, and assert the workflow artifact handoff without a redundant download-and-rehash round trip. The workflow contract tests cover the unified entry point, event/command routing, reusable workflow boundaries and permission policy. Actual GitHub Actions behavior must also be checked with a branch-scoped workflow run. The root validate command runs the root integration suite explicitly, with a sanitized environment, then runs cw validate packages (all packages, must group). The root `package.json` script owns the default `--env-file` and `--output-dir` options for validation and both Preview deployment shortcuts; command-line values after `--` override those defaults. Each deployment shortcut also has a `:dry-run` alias. The root runner records redacted step logs and a summary under `.output/workspace-runs/`, and reports only the manifest, command result, command logs and event stream from new CLI observability runs under `.output/runs/`. Package-owned tests remain under each package's `tests/` directory and are selected through each package's `creatorWorkspaceValidation` declaration.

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

Live tests run against a deployed HTTPS application without deployment credentials. Standalone `cw test:live` calls require `<APPLICATION_ID>_APP_BASE_URL` (for example, `IDEA_GARDEN_APP_BASE_URL` or `IDENTITY_HUB_APP_BASE_URL`) or the `APP_BASE_URL` compatibility fallback. The canonical `cw workflow deploy` sequence runs local tests, builds, deploys, then passes the URL returned by the deployment provider directly to live verification; it does not require a static URL variable. Root `deploy:idea-garden` and `deploy:identity-hub` scripts use this end-to-end workflow. Browser tests remain application-owned and should run only against isolated test/Preview resources. See [Playwright guidance](PLAYWRIGHT.md).
