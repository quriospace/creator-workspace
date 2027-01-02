# Platform workspaces

Owns workspace source materialization, dependency preparation and generated application-artifact cleanup. `cleanApplicationArtifacts()` removes app `dist/`, `.wrangler/` and `.creator-workspace/` directories while preserving source and configuration files. CW command output cleanup belongs to platform-observability. It consumes the workspace graph and materialization plan from `@creator-workspace/platform-registry`, then performs remote Git clone/fetch/checkout, verifies the resulting revisions and completed graph, enforces safe directory creation, and installs each registered workspace's dependencies independently.

Import the lifecycle API from `@creator-workspace/platform-workspaces`. The package uses the normal Git CLI and inherited process environment/credential helpers. GitHub Actions invokes it in the unprivileged execution job, where registered remote repositories are cloned anonymously; it does not receive the resolver or publisher token. Dependency installation always disables lifecycle scripts.

The Creator Workspace checkout used to bootstrap this package is the one unavoidable adapter bootstrap. Once the CLI is running, this package materializes every other registered remote workspace itself. Workspace discovery and graph interpretation remain owned by the registry.
