# Testing and validation

## Validation ownership

All package, application and workspace validation is coordinated by `@creator-workspace/platform-validation`. Registry discovers and resolves records but does not interpret check declarations.

- Workspace and package validation automatically infer a required `unit-tests` check from each owner's `scripts.test` during pre-validation; no opt-in metadata or manifest migration is required. Workspace roots and packages without `scripts.test` remain discoverable and do not receive synthetic empty validation results.
- Additional script checks are declared in `creatorWorkspaceValidation.checks` with only `id`, `script`, `required`, and optional `tags`. The executor is always the script executor; phases are not user-configurable.
- Optional script checks require tags. `--tag a,b` selects a check only when it declares both `a` and `b` (all requested tags must match); tags are conjunctive. `--all` selects every declared script check, including optional checks. Required script checks run regardless of tags.
- Package discovery validates npm package names and complete semantic versions. There is no separate package-contract execution result for manifest fields already consumed by npm. Workspace and application contracts remain registry-owned and are validated during discovery.
- Application build checks are native, required pre-checks. Profile-specific live tests are native, required live-phase checks invoked through `cw test:live` or the workflow live-verification stage with an explicit profile. Native checks are not owner-declared script checks and are not selected by tags.
- Every validation script receives the same allowlisted environment, independent of required/optional status. Npm user and global config are isolated from runner configuration.
- Workspace roots are validation owners as well as graph and application-root configuration owners. Their root `scripts.test` and any declared `creatorWorkspaceValidation.checks` are executed by `cw validate workspaces`, once per registered workspace. `cw validate packages` remains scoped to packages and does not execute workspace-root scripts.
- Script/native check failures are isolated per owner; independent checks continue, and any failure keeps the aggregate result failed. Plans share declaration selection and native application check definitions with execution, including declaration errors.
- Platform validation executes script checks and profile-specific live-test modules directly, delegates build checks to platform-build, and owns check events and aggregate results. There is no separate platform-testing package.
- Workflow orchestration sequences operational stages only; platform-validation owns validation target coordination, rules, check execution and aggregate results.

## Validation inventory and results

A validation plan and its execution result expose discovered and selected workspaces, packages and applications, plus planned and executed checks. Discovery records what the registry found; selection records what matched the requested scope and selectors. The inventory does not report separate eligibility or exclusion decisions because the planner does not implement an independent policy for them.

Each check result retains its owner identity/path, check ID, executor, script or native phase, requiredness, tags, status, diagnostic and execution timing/exit information when available. Plan mode returns the same discovery and selection inventory without executing checks.

The CLI summary and JSON output are projections of this result. Platform observability stores one aggregate `result.json` at the run root and models each check as a child task with its own lifecycle, diagnostic and output artifacts. Raw stdout/stderr are task-scoped rather than concatenated into a command-wide log. GitHub verifies the local output and prints redacted failure diagnostics in the workflow job log; it does not upload the full output directory or generate an alternate validation report.

## Repository validation

The root `npm run validate` is a direct alias for `cw validate workspaces`. Platform validation discovers and executes each registered workspace root's `scripts.test` during pre-validation, alongside package and application checks; it does not require a root wrapper or a separate root-test step. Root integration tests that exercise validation use isolated fixture workspaces and narrow package selectors; they must not recursively validate the repository's full package inventory, because workspace validation runs those package tests separately. `npm test` remains the independent root implementation and architecture test command.

## Workflow validation

Deployment runs pre-validation (including the application contract and build), deployment, then live validation against the HTTPS URL returned by deployment. Dry runs do not perform live verification.

Migration plan is read-only. Migration apply runs pre-validation and then applies migrations. There is no post-validation stage because no independent post-migration guarantee is currently defined; the migration executor validates its ledger, source ordering and checksums while applying.

## Verification

Run focused package checks before the root suite:

```sh
npm test --prefix packages/platform/validation
npm test --prefix packages/platform/registry
npm test --prefix packages/platform/orchestration
npm test --prefix packages/platform/cli
npm test
npm run validate
```

Record the exact commit and GitHub Actions evidence for verification.
