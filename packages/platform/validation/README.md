# Platform validation

This package is the only validation policy, coordination and execution entry point. Its supported API is `createValidationPlan` and `runValidation` for direct planning/execution, plus `runLocalValidation` for the CLI test operation and `runValidationStage`/`runLiveValidation` for orchestration lifecycle boundaries. Declaration parsing and check selection are internal implementation details, not public package APIs.

Check types:
- `script`: an owner-declared optional or required `package.json` script check. Tags apply only to these declared script checks.
- `build`: a native, required application pre-check delegated to platform-build.
- `live`: a native, required application live check that loads the profile entry point declared by `creatorWorkspaceApp.tests.live`, requires an explicit preview/production profile and an HTTPS deployment URL, and preserves the application-facing `runLiveTests({ application, profile, baseUrl, sourceCommit, events })` contract. It is selected by the live validation phase, not by script tags.

Package discovery enforces npm package identity and complete semantic-version syntax. It does not add a second package-contract executor for scripts or dependency maps that npm already consumes. Workspace and application contracts are checked by their registry discovery paths.

## Plan and result inventory

Plans and execution results include an inventory of discovered and selected workspaces, packages and applications. `discovered` records the owners returned by registry discovery; `selected` records the owners retained by the requested scope and selector. The inventory does not claim a separate eligibility or exclusion decision because the current planner does not implement such a policy. Workspace roots and packages with `scripts.test` automatically receive the required `unit-tests` check during pre-validation; owners without that script remain discoverable and do not receive synthetic empty validation results. Application and workspace records retain their IDs and relative paths.

The inventory's `checks.planned` collection describes the checks selected by the plan. Execution results add `checks.executed`, while the per-check results retain owner path, executor, script or native phase, requiredness, tags, outcome, diagnostic and timing/exit information where available. Plan mode returns the same inventory and planned checks with an empty executed collection; it does not create an observability run unless capture is explicitly enabled. The CLI summary is a presentation of this result; it does not rediscover or reinterpret validation state.

CLI validation commands persist one aggregate result at `.output/runs/<run-id>/result.json`. Every planned check is also a child task in the run manifest, with its own `task.json` and task-scoped stdout/stderr artifacts. Events carry task identity, while the aggregate result remains the only full copy of per-check result data. `--output-dir` or `CW_OUTPUT_DIR` selects another location.

Every script check, required or optional, receives the same restricted environment (`PATH`, platform temp/home variables and CI flags). No script inherits arbitrary process variables, and npm user/global configuration files are disabled for validation subprocesses. This limits inherited configuration and credentials; it is not a sandbox, and scripts retain the runner process's filesystem and network access. Workspace roots are executable validation owners: their `scripts.test` and declared `creatorWorkspaceValidation.checks` run during pre-validation. Workspace validation composes workspace-root, package and application checks.

Workspace and package validation automatically infer a required `unit-tests` check whenever the corresponding root or package manifest contains `scripts.test`. No additional declaration is required for conventional unit tests. Owners without `scripts.test` remain discoverable and simply contribute no inferred unit-test check.

Workspace roots, packages and applications may declare additional script checks in `creatorWorkspaceValidation.checks`. The declaration is optional and supports only the `checks` property; each entry contains `id`, `script`, `required`, and optional `tags`. Required script checks run by default; an optional script check runs when all tags supplied through `--tag` are present on that check, or when `--all` is set. Optional checks that are not selected remain visible in the plan and result as `skipped`, with the selection reason. Owners with no inferred or declared checks do not receive synthetic empty validation results. Native build and live checks are not user-declared script checks and are not controlled by script tags.

Live-test modules currently execute in-process with a temporarily restricted `process.env`. Since environment variables are process-global, live validation must remain sequential; move execution to isolated subprocesses before introducing concurrent live checks.

Workflow orchestration calls this package at lifecycle boundaries. Migration apply runs pre-validation before applying migrations; no empty post-validation stage is advertised.
