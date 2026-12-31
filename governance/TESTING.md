# Testing and validation

## Validation ownership

All package, application and workspace validation is coordinated by `@creator-workspace/platform-validation`. Registry discovers and resolves records but does not interpret check declarations.

- Package validation automatically infers a required `unit-tests` check from `scripts.test`; no package-wide opt-in metadata or manifest migration is required. Packages without `scripts.test` remain discoverable and do not receive synthetic empty validation results.
- Additional script checks are declared in `creatorWorkspaceValidation.checks` with only `id`, `script`, `required`, and optional `tags`. The executor is always the script executor; phases are not user-configurable.
- Optional script checks require tags. `--tag a,b` selects a check only when it declares both `a` and `b` (all requested tags must match); tags are conjunctive. `--all` selects every declared script check, including optional checks. Required script checks run regardless of tags.
- Package discovery validates npm package names and complete semantic versions. There is no separate package-contract execution result for manifest fields already consumed by npm. Workspace and application contracts remain registry-owned and are validated during discovery.
- Application build checks are native, required pre-checks. Profile-specific live tests are native, required live-phase checks invoked through `cw test:live` or the workflow live-verification stage with an explicit profile. Native checks are not owner-declared script checks and are not selected by tags.
- Every validation script receives the same allowlisted environment, independent of required/optional status. Npm user and global config are isolated from runner configuration.
- Workspace-owned script checks are intentionally unsupported: workspaces own graph and application-root configuration, while package and app owners declare executable checks. Workspace validation composes workspace, package and app validation.
- Script/native check failures are isolated per owner; independent checks continue, and any failure keeps the aggregate result failed. Plans share declaration selection and native application check definitions with execution, including declaration errors.
- Platform validation executes script checks and profile-specific live-test modules directly, delegates build checks to platform-build, and owns check events and aggregate results. There is no separate platform-testing package.
- Workflow orchestration sequences operational stages only; platform-validation owns validation target coordination, rules, check execution and aggregate results.

## Validation inventory and results

A validation plan and its execution result expose the same inventory:

- **Discovered** records describe what the registry found.
- **Selected** records describe what matched the requested scope and selectors.
- **Eligible** records describe what is allowed to participate under validation policy.
- **Excluded** records include the reason a discovered target was not eligible; a package is not excluded merely because it lacks `creatorWorkspaceValidation`.
- **Planned** checks describe the checks that the plan selected.
- **Executed** checks describe the checks actually invoked or contract-validated.

Each check result retains its owner identity/path, check ID, executor, script or native phase, requiredness, tags, status, diagnostic and execution timing/exit information when available. Plan mode returns the same discovery, selection and eligibility inventory without executing checks.

The CLI summary and JSON output are projections of this result. The same structured result is persisted by platform-observability at `.output/runs/<run-id>/command/result.json` beside the event stream, logs and manifest. GitHub uploads that same output directory and links it from the PR result; it does not generate an alternate validation report.

## Repository validation

The root `npm run validate` remains a repository-level composition: it runs root integration/architecture tests and then invokes the canonical platform workspace validation command. The root runner records those top-level steps and references the detailed platform-observability run; it does not reimplement package/app/workspace discovery, check selection or execution. GitHub invokes the same declared npm script through the shared command runner, so local and CI behaviour use the same script and validation path.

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
