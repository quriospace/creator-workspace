# Testing and validation

## One validation authority

All package, application and workspace validation is planned and coordinated by `@creator-workspace/platform-validation`. Registry discovers and resolves records but returns raw manifests without interpreting check declarations.

- A conventional `scripts.test` is inherently inferred as the required `unit-tests` check; declarations using either the `unit-tests` ID or the `test` script are rejected.
- Other script checks are declared in `creatorWorkspaceValidation.checks` with `id`, `script`, `required`, optional `tags`, and optional `phase`.
- Check phases are `pre` (default), `post`, or `both`. Optional checks require tags and are selected only when requested or when `--all` is used.
- Workspace, package and application contracts are represented as required contract checks. Workspace contracts validate graph/application-root declarations; package contracts validate npm manifest identity, semantic version, scripts and dependency maps; application contracts validate the Creator Workspace app v2 contract and its referenced paths. These are distinct guarantees, not interchangeable schemas.
- Application build checks are native pre-checks. Profile-specific live tests are a native live check.
- Every validation script receives the same allowlisted environment, independent of required/optional status. Npm user and global config are isolated from the runner configuration.
- Workspace-owned script checks are intentionally unsupported: workspaces own graph and application-root configuration, while package and app owners declare executable checks. Workspace validation composes the workspace contract with package and app validation.
- Script/native check failures are isolated per owner; independent checks continue, and any failure keeps the aggregate result failed. Plans share declaration selection and native application check definitions with execution.
- Platform validation dispatches script, contract, build and live-test executors and owns check events and aggregate results.
- Workflow orchestration sequences operational stages; it does not own validation rules or check execution.

## Workflow validation

Deployment runs pre-validation (including build), deployment, then live validation against the HTTPS URL returned by deployment. Dry runs do not perform live verification.

Migration plan is read-only. Migration apply runs pre-validation, migration, and post-validation. Post-validation runs checks declared for `post` or `both`. A post-validation failure does not imply rollback.

## Verification

Run focused package checks before the root suite:

```sh
npm test --prefix packages/platform/validation
npm test --prefix packages/platform/registry
npm test --prefix packages/platform/orchestration
npm test --prefix packages/platform/cli
npm test
npm run validate:workspace
```

Record the exact commit and GitHub Actions evidence for verification. A prior commit's green run does not verify a newer head.
