# Testing and validation

## One validation authority

All package, application and workspace checks are planned and coordinated by the platform-validation package. The conventional package.json test script is inferred as required unit tests. Other script checks are explicitly declared with required/optional policy and tags. Application contract and build checks are automatic in app scope. Live-test execution is invoked through validation with an explicit profile and deployed HTTPS URL.

Registry owns discovery and resolution, not validation policy. Workflow orchestration owns deployment and migration stage order, not validation execution.

## Workflow validation

Deployment runs pre-validation, deploys, then performs post-deployment live validation against the URL returned by deployment. Dry runs do not perform live verification. Migration plan is read-only; migration apply runs pre-validation, migration, and post-validation. Post-validation failure reports the workflow failure without claiming rollback.

## Verification

Run focused package checks before the root suite: platform-validation, platform-orchestration, platform-cli, npm test, and npm run validate:workspace. Record exact commit and GitHub Actions evidence; older green runs do not verify a newer head.
