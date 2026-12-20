# GitHub workflow operations

## Workflow inventory

| Workflow | Trigger | Responsibility |
| --- | --- | --- |
| validate-package-platform.yml | PR/push contract check; authorized validation command; manual dispatch | Validate package contracts automatically and run requested package validation tiers against an exact commit. |
| deploy-app-preview.yml | Authorized /deploy-app-preview command | Require exact-HEAD package-contracts and must validation, then deploy the selected app Preview. |
| deploy-app-production.yml | Manual dispatch from main | Require exact-main package-contracts and must validation, confirmation and the protected Production environment. |
| deploy-app.yml | Reusable workflow | Shared package application build, deploy and live verification. |
| migrate-app-preview.yml | Manual dispatch | Explicit Development migration plan/apply. |
| migrate-app-production.yml | Manual dispatch | Explicit Production migration plan/apply with protected environment. |
| migrate-app.yml | Reusable workflow | Shared package migration executor. |
| deploy-browser-mcp-preview.yml | Authorized /deploy-browser-mcp-preview command | Build the standalone Browser MCP package without credentials, then deploy a per-PR Worker with trusted configuration and Development-only credentials. |
| cleanup-browser-mcp-preview.yml | PR closed | Delete that PR\u2019s isolated Browser MCP Worker from the Development account. |

## Validation

Package contract checks run automatically on PR updates and main pushes. Expensive package tests are on demand.

- /validate-package must runs mandatory package tests/builds.
- /validate-package browser runs package-declared browser suites.
- /validate-package all runs mandatory and browser suites plus any additional comprehensive checks declared by packages.
- /validate-workspace is retained as an alias for all.

The workflow creates commit-bound checks. PR validation records the exact base SHA; Main validation records the exact main commit. A successful check for an earlier commit or an earlier PR base is not valid. Deployment authorization triggers must validation when no successful exact-revision check exists, waits for completion and blocks on failure, timeout or revision change.

## Preview deployment

Comment /deploy-app-preview followed by an application ID on an open same-repository PR. The workflow validates the exact PR HEAD and base, builds without deployment credentials, and deploys the inspected artifact. Application concurrency covers deployment and live verification. Development resources must be isolated from Production and safe for PR-controlled application code.

The Browser MCP service is separate from consumer apps. Comment /deploy-browser-mcp-preview on an open PR to build its exact prospective merge revision and deploy the standalone Preview Worker. Its Browser Run binding, OAuth KV namespace, Turnstile configuration and passphrase are Development-only. It is never deployed to Production.

## Production and migrations

Production app deployment is a manual dispatch from main with explicit confirmation. Exact-main validation and the Production environment approval remain mandatory. Database migrations are manual plan/apply operations; Production apply requires protected-environment approval.
