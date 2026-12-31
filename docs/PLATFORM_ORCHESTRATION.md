# Validation and workflow orchestration

## Responsibility boundaries

- **Registry** discovers workspaces, packages and applications, validates identity and ownership, and resolves selectors. It returns raw package manifests and does not interpret validation declarations.
- **Platform validation** is the only validation policy and coordination layer. It validates declarations, infers conventional unit tests, plans and selects checks, dispatches executors, and aggregates events/results.
- **Execution adapters** retain mechanics. Script checks use npm; native executors call the build and live-test adapters. Deployment and migration packages remain operational executors, not validation policy owners.
- **Workflow orchestration** coordinates named lifecycle stages only. It delegates each validation stage to platform validation.
- **CLI** parses commands and delegates to validation or workflow orchestration.
- **GitHub Actions** selects the source revision and environment, installs dependencies, and invokes the CLI. It does not duplicate validation policy.

## Check declaration

The conventional `scripts.test` is inherently understood as the required `unit-tests` check. Do not redeclare it. Other script checks use:

```json
{
  "creatorWorkspaceValidation": {
    "checks": [
      { "id": "lint", "script": "lint", "required": true, "phase": "pre" },
      { "id": "browser-tests", "script": "test:browser", "required": false, "tags": ["browser"], "phase": "both" },
      { "id": "smoke", "script": "test:smoke", "required": true, "phase": "post" }
    ]
  }
}
```

`phase` is `pre` by default and may be `pre`, `post`, or `both`. Optional checks require tags and are selected only when requested (or with `--all`). Declarations name checks; scripts are the implementation. Platform-owned checks use native executors and are not disguised as package scripts.

## Native application checks

Application contract validation is a native pre-check. The declared application build is a native pre-check, and the platform build executor creates and verifies the artifact manifest. Profile-specific live assertions are a native live check; the existing `creatorWorkspaceApp.tests.live` entry paths are the safe application-owned inputs to that executor.

## Workflow lifecycle

Deployment executes:

1. **Prepare:** pre-validation, including application contract, build and required pre checks.
2. **Deploy:** upload the already-built artifact through the deployment package.
3. **Verify:** live validation through the live-test executor, using the HTTPS URL returned by deployment.

A dry-run deployment still performs prepare and the provider dry-run, but does not run live verification because no deployment was uploaded.

Migration plan is read-only. Migration apply executes pre-validation, migration apply, then post-validation. Post-validation selects checks declared with `phase: "post"` or `"both"`. A post-validation failure reports workflow failure; it does not claim that an already-applied migration was rolled back.

Workflow orchestration retains operation-journal callbacks and workflow events. Check-level events and aggregate results originate from platform validation.
