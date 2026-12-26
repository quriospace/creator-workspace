# Platform workspaces

Owns the complete registered-workspace lifecycle: manifest interpretation, graph discovery, source validation, filesystem boundary and symlink checks, remote Git materialization, final graph verification and independent dependency installation.

Import the public API from `@creator-workspace/platform-workspaces`. The package uses the normal Git CLI and inherited process environment/credential helpers. GitHub Actions invokes it in the unprivileged execution job, where registered remote repositories are cloned anonymously; it does not receive the resolver or publisher token. Dependency installation always disables lifecycle scripts.

The Creator Workspace checkout used to bootstrap this package is the one unavoidable adapter bootstrap. Once the CLI is running, this package materializes every other registered remote workspace itself.
