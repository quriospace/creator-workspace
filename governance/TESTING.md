# Testing and validation

## One validation authority

All package, application and workspace validation is coordinated by `@creator-workspace/platform-validation`. Registry discovers and resolves records but returns raw manifests without interpreting check declarations.

- Package validation is opt-in: a package must declare an object-valued `creatorWorkspaceValidation` to enter package validation and execution. The declaration supports only the optional `checks` property; unknown or misspelled properties are rejected. A package without that declaration remains discoverable and selectable as an ordinary npm package. In broad package/workspace validation it appears as a skipped `validation-opt-in` result and is not executed. When explicitly targeted with `--package`, it is blocked and the command exits unsuccessfully, because the requested package received no validation coverage. The concise `{}` declaration is a valid opt-in; `checks` is optional and defaults to an empty list. When `scripts.test` exists, it is inferred as the required `unit-tests` check. Declarations cannot redefine that inferred check.
- **Why opt-in:** discovery must not imply permission to execute package-owned scripts. An opt-out default would automatically enroll a newly discovered package as soon as it happened to define `scripts.test`. Explicit opt-in keeps package inventory independent from validation policy and allows incomplete/next-state packages to remain discoverable without running checks. The declarations added to existing packages are a one-time migration preserving their previous validation coverage; future packages opt in only when they are ready.
- Additional script checks are declared in `creatorWorkspaceValidation.checks` with only `id`, `script`, `required`, and optional `tags`. The executor is always the script executor; phases are not user-configurable.
- Optional script checks require tags. `--tag a,b` selects a check only when it declares both `a` and `b` (all requested tags must match); tags are conjunctive. `--all` selects every declared script check, including optional checks. Required script checks run regardless of tags.
- Package discovery validates npm package names and complete semantic versions. There is no separate package-contract execution result for manifest fields already consumed by npm. Workspace and application contracts remain registry-owned and are validated during discovery.
- Application build checks are native, required pre-checks. Profile-specific live tests are native, required live-phase checks invoked through `cw test:live` or the workflow live-verification stage with an explicit profile. Native checks are not owner-declared script checks and are not selected by tags.
- Every validation script receives the same allowlisted environment, independent of required/optional status. Npm user and global config are isolated from runner configuration.
- Workspace-owned script checks are intentionally unsupported: workspaces own graph and application-root configuration, while package and app owners declare executable checks. Workspace validation composes workspace, package and app validation.
- Script/native check failures are isolated per owner; independent checks continue, and any failure keeps the aggregate result failed. Plans share declaration selection and native application check definitions with execution, including declaration errors.
- Platform validation executes script checks and profile-specific live-test modules directly, delegates build checks to platform-build, and owns check events and aggregate results. There is no separate platform-testing package.
- Workflow orchestration sequences operational stages only; platform-validation owns validation target coordination, rules, check execution and aggregate results.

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
