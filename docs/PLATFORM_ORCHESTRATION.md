# Validation and workflow orchestration

## Responsibility boundaries

- Registry discovers workspaces, packages and applications and resolves selectors.
- Platform validation is the sole authority for validation declarations, planning, selection, execution coordination, events and aggregate results.
- Build, testing, deployment and migration packages retain their execution mechanics as adapters.
- Workflow orchestration sequences named operational stages and passes operation context; it does not implement validation policy or dispatch checks independently.
- CLI parses commands and delegates to validation or workflow orchestration.
- GitHub Actions selects revisions and environments and invokes the CLI.

## Workflow stages

Deployment runs application pre-validation, deployment, then post-deployment live validation using the HTTPS URL returned by deployment. Dry runs never run live verification.

Migration planning remains read-only. Migration apply runs pre-validation, migration apply, and post-validation. A post-validation failure does not imply that an already-applied migration was rolled back.

The same workflow definitions run locally and through GitHub Actions.
