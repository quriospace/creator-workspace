# Agent instructions

GitHub is the source of truth. Work on task branches and pull requests. Never commit to main, force-push, rewrite shared history or merge without explicit approval.

## Package architecture

- Deployable applications live under `packages/apps`.
- Reusable capabilities live under `packages/capabilities`.
- Infrastructure and host-service implementations live under `packages/providers`.
- Platform contracts and operation executors live under `packages/platform`.
- Request-time composition lives under `packages/runtime`.

Applications own product code, dependencies, build scripts, tests, live-test assertions, migrations and declarative operation metadata. Platform packages own generic operation execution. Providers own infrastructure-specific behavior. GitHub Actions owns source authorization, protected environments, concurrency and credential delivery.

Application manifests declare contract v2 in `package.json`. Keep credentials out of manifests, source, build output and artifacts. Use package root exports rather than importing implementation subpaths. See [package architecture](docs/CREATOR_WORKSPACE_ARCHITECTURE.md) for boundaries and contracts.

## Validation and operations

The `Validate package platform` workflow is the authoritative automated package validation. Its `package-contracts` job tests platform, provider, runtime, capability and application packages, checks deployment workflow policy, and builds the reference applications. See [Package validation](governance/TESTING.md) for scope and local commands, and [GitHub Actions operations](governance/GITHUB_WORKFLOW.md) for exact triggers and deployment gates.

When adding a package, update the workflow's dependency installation and test steps. Application operations are invoked through the package CLI or app-owned npm scripts. See [Platform operations](docs/PLATFORM_OPERATIONS.md) for CLI and artifact behavior.

## Security

Build, test and dependency installation must not receive deployment credentials. Preview and Production resources and credentials must remain isolated. The Preview deployment step uses Development credentials; deployed Preview applications receive only their declared Development runtime bindings. Production requires explicit authorization and protected-environment approval. Migrations are explicit plan/apply operations; never apply them automatically. The authoritative workflow and environment procedures are in [GitHub Actions operations](governance/GITHUB_WORKFLOW.md).

## Commit discipline

One assigned task or review iteration produces one consolidated commit by default. Use Git Data API tree/commit operations for multi-file changes. Never rewrite shared history. Validate through GitHub Actions and never claim unverified tests passed.
