# Platform validation

This package is the only validation policy, coordination and execution entry point. Its supported API is `createValidationPlan` and `runValidation` for direct planning/execution, plus `runLocalValidation` for the CLI test operation and `runValidationStage`/`runLiveValidation` for orchestration lifecycle boundaries. Declaration parsing and check selection are internal implementation details, not public package APIs.

Check types:
- `script`: an owner-declared optional or required `package.json` script check. Tags apply only to these declared script checks.
- `build`: a native, required application pre-check delegated to platform-build.
- `live`: a native, required application live check that loads the profile entry point declared by `creatorWorkspaceApp.tests.live`, requires an explicit preview/production profile and an HTTPS deployment URL, and preserves the application-facing `runLiveTests({ application, profile, baseUrl, sourceCommit, events })` contract. It is selected by the live validation phase, not by script tags.

Package discovery enforces npm package identity and complete semantic-version syntax. It does not add a second package-contract executor for scripts or dependency maps that npm already consumes. Workspace and application contracts are checked by their registry discovery paths.

## Plan and result inventory

Plans and execution results include an inventory of discovered and selected workspaces, packages and applications. Package records distinguish selection from validation eligibility; packages without the explicit opt-in declaration are retained in the discovered/selected inventory with an exclusion reason rather than disappearing from bulk validation output. Application and workspace records retain their IDs and relative paths.

The inventory's `checks.planned` collection describes the checks selected by the plan. Execution results add `checks.executed`, while the per-check results retain owner path, executor, script or native phase, requiredness, tags, outcome, diagnostic and timing/exit information where available. Plan mode returns the same inventory and planned checks with an empty executed collection. The CLI summary is a presentation of this result; it does not rediscover or reinterpret validation state.

CLI validation commands persist this same result by default under `.output/runs/<run-id>/command/result.json`. `--output-dir` or `CW_OUTPUT_DIR` selects another location. This makes direct local validation, command-lifecycle execution and GitHub artifact output use the same observability contract.

Every script check, required or optional, receives the same restricted environment (`PATH`, platform temp/home variables and CI flags). No script inherits arbitrary process variables, and npm user/global configuration files are disabled for validation subprocesses. There is intentionally no workspace-owned script-check declaration surface: workspaces own graph and application-root configuration, while executable script checks belong to packages and applications. Workspace validation composes workspace, package and app results.

Package script validation is opt-in through the presence of an object-valued `creatorWorkspaceValidation` declaration. Packages without that declaration remain ordinary discovered npm packages and are excluded from validation planning and execution. The concise empty object `{}` is sufficient to opt in; `checks` is optional and defaults to an empty list. Within an opted-in package, `scripts.test` is inferred as required `unit-tests`. Additional declarations contain only `id`, `script`, `required`, and optional `tags`. Required script checks run by default; an optional script check runs when all tags supplied through `--tag` are present on that check, or when `--all` is set. Multiple requested tags are conjunctive. Native build and live checks are not user-declared script checks and are not controlled by script tags.

Opt-in is intentional rather than opt-out: package discovery is an inventory/resolution concern, not permission to execute package-owned scripts. With opt-out, a newly discovered package could enter platform execution merely because it happened to define `scripts.test`. The explicit declaration makes that execution boundary reviewable and lets incomplete or next-state packages remain discoverable without becoming validation targets. The declarations added to the existing package manifests are a one-time migration to preserve the repository's pre-existing package-test coverage; they are not a requirement to add validation metadata to every future package.

Live-test modules currently execute in-process with a temporarily restricted `process.env`. Since environment variables are process-global, live validation must remain sequential; move execution to isolated subprocesses before introducing concurrent live checks.

Workflow orchestration calls this package at lifecycle boundaries. Migration apply runs pre-validation before applying migrations; no empty post-validation stage is advertised.
