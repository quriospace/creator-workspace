# Platform workspaces

Owns workspace source materialization and dependency preparation. It consumes the workspace graph and materialization plan from `@creator-workspace/platform-registry`, then performs remote Git clone/fetch/checkout, verifies the resulting revisions and completed graph, enforces safe directory creation, and installs each registered workspace's dependencies independently.

Import the lifecycle API from `@creator-workspace/platform-workspaces`. The package uses the normal Git CLI and inherited process environment/credential helpers. GitHub Actions invokes it in the unprivileged execution job, where registered remote repositories are cloned anonymously; it does not receive the resolver or publisher token. Dependency installation always disables lifecycle scripts.

The Creator Workspace checkout used to bootstrap this package is the one unavoidable adapter bootstrap. Once the CLI is running, this package materializes every other registered remote workspace itself. Workspace discovery and graph interpretation remain owned by the registry.

The package also owns cleanup of generated workspace, package and application directories. Its cleanup removes `dist/` at workspace, package and application roots, plus application `.wrangler/` and `.creator-workspace/` metadata (including the application operation journal). It preserves every `node_modules/` directory. The CLI coordinates this with platform-observability, which removes `.output/` command captures from each registered workspace.
