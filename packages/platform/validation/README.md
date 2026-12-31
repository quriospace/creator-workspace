# Platform validation

This package is the only validation policy, coordination and execution entry point. It owns declaration parsing, conventional check inference, selection, script and live-test execution, check events and aggregate reporting.

Executors:
- `script`: runs a declared package.json script.
- `build`: invokes the platform build package for an application pre-check.
- `live`: loads the application-owned profile entry point declared by `creatorWorkspaceApp.tests.live`, requires an explicit preview/production profile and an HTTPS deployment URL, and preserves the application-facing `runLiveTests({ application, profile, baseUrl, sourceCommit, events })` contract.

Package discovery enforces npm package identity and complete semantic-version syntax. It does not add a second package-contract executor for scripts or dependency maps that npm already consumes. Workspace and application contracts are checked by their registry discovery paths.

Every script check, required or optional, receives the same restricted environment (`PATH`, platform temp/home variables and CI flags). No script inherits arbitrary process variables, and npm user/global configuration files are disabled for validation subprocesses. There is intentionally no workspace-owned script-check declaration surface: workspaces own graph and application-root configuration, while executable script checks belong to packages and applications. Workspace validation composes workspace, package and app results.

The conventional `scripts.test` is inferred as required `unit-tests`. Other declarations contain only `id`, `script`, `required`, and optional `tags`; every declared script runs during pre-validation. Live checks are platform-owned application checks, not user-declared script phases.

Live-test modules currently execute in-process with a temporarily restricted `process.env`. Since environment variables are process-global, live validation must remain sequential; move execution to isolated subprocesses before introducing concurrent live checks.

Workflow orchestration calls this package at lifecycle boundaries. Migration apply runs pre-validation before applying migrations; no empty post-validation stage is advertised.
