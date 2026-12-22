# Agent instructions

GitHub is the source of truth. Work on task branches and pull requests. Never commit to main, force-push, rewrite shared history or merge without explicit approval.

## Package architecture

- Deployable applications live under `packages/apps`.
- Reusable capabilities live under `packages/capabilities`.
- Infrastructure and host-service implementations live under `packages/providers`.
- Platform contracts and operation executors live under `packages/platform`.
- Request-time composition lives under `packages/runtime`.

Applications own product code, dependencies, build scripts, tests, live-test assertions, migrations and declarative operation metadata. Platform packages own generic operation execution. Providers own infrastructure-specific behavior. GitHub Actions owns source authorization, protected environments, concurrency and credential delivery.

Application manifests declare contract v2 in `package.json`. Keep credentials out of manifests, source, build output and artifacts. Use package root exports rather than importing implementation subpaths.

## Validation

The `Validate package platform` workflow runs automatically for relevant pull-request changes and pushes to `main`. Its `package-contracts` job installs and tests platform, provider, runtime, capability and application packages, checks deployment workflow policy, and builds the reference applications.

When adding a package, update the workflow's dependency installation and test steps so the package is covered. Run package tests locally with `npm test --prefix <package-directory>`. Run application operations through the package CLI or the application's npm scripts.

## Security

Build, test and dependency installation must not receive deployment credentials. Preview and Production resources and credentials must remain isolated. The Preview deployment step uses Development credentials; deployed Preview applications receive only their declared Development runtime bindings. Production requires explicit authorization and protected-environment approval. Migrations are explicit plan/apply operations; never apply them automatically.

## Commit discipline

One assigned task or review iteration produces one consolidated commit by default. Use Git Data API tree/commit operations for multi-file changes. Never rewrite shared history. Validate through GitHub Actions and never claim unverified tests passed.
