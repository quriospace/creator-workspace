# Testing and validation

## Package validation

Package owners declare checks in `creatorWorkspaceValidation` in their `package.json`. The registry validates declarations, discovers local `file:` dependencies and selects changed packages plus transitive dependents. The orchestration package installs selected packages and runs their declared scripts.

- `must`: required package checks used by Preview/Production gates.
- `browser`: browser-specific checks where declared.
- `all`: the deduplicated union of all declared groups.
- `--contracts-only`: validate package declarations without executing package scripts.

Run locally:

```sh
cw validate packages --contracts-only
cw validate packages --variant must
cw validate packages --variant browser
cw validate packages --variant all
cw validate packages --package <package-id>
cw validate packages --scope changed --base <base-sha> --head <head-sha>
```

Changed-scope validation requires exact base and head revisions. Unknown paths select all packages; an unavailable comparison fails closed rather than silently skipping tests.

## GitHub Actions

The automatic package-manifest check runs on PRs and pushes to main. The required `must` tier runs automatically on PRs, and the full `all` tier runs on pushes to main. Trusted PR comments and manual dispatch run additional requested tiers or targeted package sets. Preview and Production require the successful required-tier and package-manifest checks for the exact source revision.

See [GitHub Actions operations](GITHUB_WORKFLOW.md) for command syntax, triggers, check names and environment policy.

## Application tests

Applications own their test scripts and fixtures. The platform executes those declarations; it does not duplicate application tests in the platform package. Run an app's tests from its package:

```sh
npm test --prefix packages/apps/idea-garden
npm test --prefix packages/apps/identity-hub
```

## Workflow and platform policy tests

The platform policy suite checks registry/orchestration dependency direction, CLI behavior, package validation selection, exact revision gates, Preview/Production environment separation, workflow stage delegation, operation journals and deployment policy.

```sh
npm test --prefix packages/platform/registry
npm test --prefix packages/platform/orchestration
npm test --prefix packages/platform/cli
node --test tests/package-validation.test.mjs tests/package-platform-policy.test.mjs tests/app-deployment-environments.test.mjs
```

The GitHub validation workflow also runs actionlint against the package workflow set. A successful local command is not a substitute for checking the exact GitHub Actions run attached to the PR HEAD.

## Live and browser tests

Live tests run against a deployed HTTPS application with `APP_BASE_URL` and without deployment credentials. Browser tests remain application-owned and should run only against isolated test/Preview resources. See [Playwright guidance](PLAYWRIGHT.md).

## Generic GitHub command adapter

The CLI command-text parser is tested for quoting, invalid input and shell-operator rejection. The workflow policy suite verifies trusted PR qualification, main-only Production dispatch, exact starting-revision checkout, profile pinning, structured result reporting and the absence of shell evaluation.
