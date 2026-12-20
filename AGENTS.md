# Agent instructions

GitHub is the source of truth. Work on task branches and pull requests. Never commit to main, force-push, rewrite shared history or merge without explicit approval.

## Package architecture

- Deployable applications live under packages/apps.
- Reusable capabilities live under packages/capabilities.
- Infrastructure implementations live under packages/providers.
- Platform contracts and operation executors live under packages/platform.
- Request-time shared runtime lives under packages/runtime.
- Standalone developer/platform tools live under packages/tools.
- Do not recreate the legacy project registry, root Worker, Home portfolio, workspace assembler or project-release pipeline.

Applications own product code, build scripts, tests, live-test assertions and migrations. The platform owns generic build, deployment, testing and migration execution. Providers own infrastructure-specific behavior. GitHub workflows own source authorization, approvals, protected environments, concurrency and credentials.

## Validation

Every package declares creatorWorkspaceValidation in package.json. Package owners declare repository-relative watch patterns and must, browser and all script groups. Package directories and local file dependencies are detected automatically. Unknown paths fail safe by selecting all packages. Keep must non-empty and include all must/browser commands in all.

Validation is on demand through /validate-package must, /validate-package browser or /validate-package all. /validate-workspace remains an all-tier compatibility alias. Deployment must require successful exact-revision must validation and package-contract checks.

## Security

Build, test and dependency installation must not receive deployment credentials. Preview and Production resources and credentials must remain isolated. Preview deployments use trusted deployment tooling and inspected artifacts. Production requires explicit authorization and protected-environment approval. Migrations are explicit plan/apply operations; never apply them automatically.

## Commit discipline

One assigned task or review iteration produces one consolidated commit by default. Use Git Data API tree/commit operations for multi-file changes. Never rewrite shared history. Validate through GitHub Actions and never claim unverified tests passed.
