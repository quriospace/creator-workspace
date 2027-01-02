# Validation and workflow orchestration

## Responsibility boundaries

- **Registry** discovers workspaces, packages and applications, validates identity and ownership, and resolves selectors. It returns raw package manifests and does not interpret validation declarations.
- **Platform validation** is the only validation policy and coordination layer. It validates declarations, infers conventional unit tests, plans and selects checks, dispatches executors, and aggregates events/results.
- **Validation execution** runs declared npm scripts and profile-specific live-test modules directly. It delegates application build checks to platform-build; deployment and migration packages remain operational executors, not validation policy owners.
- **Workflow orchestration** coordinates named application lifecycle stages. Its task sequencer creates parent/child scopes, conditionally blocks dependent tasks and publishes lifecycle/output events. For CLI command sequences, it applies the shared redactor supplied by the CLI to failure diagnostics and output tails before presentation and failure-event publication. Skip reasons are redacted before they are recorded, published in task events or printed. GitHub command reports bound each line to 2 KiB and cap the serialized report at 32 KiB so diagnostics and output tails cannot exhaust job-output limits. If result validation fails after a subprocess exits, the task record retains both the validation error and subprocess exit diagnostic/output tail. The CLI carries these lifecycle records and structured validation failures into the result envelope for GitHub reporting.
- **Observability** owns durable event/output capture, redaction of persisted records, persistence, task ancestry reconstruction and run result aggregation.
- **CLI** parses commands, delegates validation and workflow operations to their platform packages, and coordinates generated-artifact cleanup through platform-workspaces and platform-observability.
- **GitHub Actions** selects the source revision and environment, installs dependencies, and invokes the CLI. It does not duplicate validation policy.

## Check declaration

The conventional `scripts.test` is automatically inferred as a required `unit-tests` check for workspace roots, packages and applications during pre-validation. No opt-in declaration is required. Additional script checks may be declared in the optional `creatorWorkspaceValidation.checks` array on any of those owners:

```json
{
  "creatorWorkspaceValidation": {
    "checks": [
      { "id": "lint", "script": "lint", "required": true },
      { "id": "browser-tests", "script": "test:browser", "required": false, "tags": ["browser"] }
    ]
  }
}
```

Optional script checks require tags. A check runs when all tags requested with `--tag` are present on its declaration; multiple requested tags are conjunctive. `--all` includes every declared script check. Required script checks run regardless of tags. These tag rules apply only to owner-declared scripts: native application build checks run in pre-validation, while native live checks run in the live phase with an explicit profile. Neither native check is represented as an optional script declaration.

## Native application checks

Application contract validation is a native pre-check. The declared application build is a native pre-check, and the platform build executor creates and verifies the artifact manifest. Profile-specific live assertions are a native live check; the existing `creatorWorkspaceApp.tests.live` entry paths are the safe application-owned inputs to that executor.

## Workflow lifecycle

Deployment executes:

1. **Prepare:** pre-validation, including application contract, build and required pre checks.
2. **Deploy:** upload the already-built artifact through the deployment package.
3. **Verify:** live validation through the live-test executor, using the HTTPS URL returned by deployment.

A dry-run deployment still performs prepare and the provider dry-run, but does not run live verification because no deployment was uploaded.

Migration plan is read-only. Migration apply executes pre-validation and then applies migrations. The migration executor itself checks source ordering, applied-ledger consistency and checksums; no separate post-validation stage is defined.

Workflow orchestration retains operation-journal callbacks and workflow events. Check-level events and aggregate results originate from platform validation.
