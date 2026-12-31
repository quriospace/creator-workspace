# Testing and validation

## One validation authority

All package, application and workspace validation is planned and coordinated by `@creator-workspace/platform-validation`. Registry discovers and resolves records but returns raw manifests without interpreting check declarations.

- A conventional `scripts.test` is inherently inferred as the required `unit-tests` check; do not redeclare it.
- Other script checks are declared in `creatorWorkspaceValidation.checks` with `id`, `script`, `required`, optional `tags`, and optional `phase`.
- Check phases are `pre` (default), `post`, or `both`. Optional checks require tags and are selected only when requested or when `--all` is used.
- Application contract and build checks are native pre-checks. Profile-specific live tests are a native live check.
- Platform validation dispatches script, build and live-test executors and owns check events and aggregate results.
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
