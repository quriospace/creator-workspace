# Platform validation

This package is the only validation policy and coordination entry point. It owns declaration parsing, conventional check inference, phase/tag selection, execution dispatch, check events and aggregate reporting.

Executors:
- `script`: runs a declared package.json script.
- `build`: invokes the platform build package for an application pre-check.
- `live`: invokes the platform testing adapter using the selected profile and deployed HTTPS URL.
- `contract`: validates npm package manifest identity, semantic version, scripts and dependency declarations. It does not claim to validate package builds or runtime artifacts. Workspace and application contracts are validated by their respective discovery/contract validators before a successful contract result is recorded.

Every script check, required or optional, receives the same restricted environment (`PATH`, platform temp/home variables and CI flags). No script inherits arbitrary process variables, and npm user/global configuration files are disabled for validation subprocesses. There is intentionally no workspace-owned script-check declaration surface: workspaces own graph and application-root configuration, while executable script checks belong to packages and applications. Workspace validation composes workspace, package and application contract/check results.

The conventional `scripts.test` is inferred as required `unit-tests`. Other declarations support `phase: "pre" | "post" | "both"` (default `pre`) and optional tags for selection.

Workflow orchestration calls this package at lifecycle boundaries. The testing package remains an executor adapter and does not own validation policy.
