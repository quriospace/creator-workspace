# Session playbook

1. Read `AGENTS.md`, the [documentation index](../docs/README.md), and the [package architecture guide](../docs/CREATOR_WORKSPACE_ARCHITECTURE.md) before choosing an owning package.
2. Read the relevant package README and contracts.
3. Identify the owning package under `packages/apps`, `packages/capabilities`, `packages/providers`, `packages/platform` or `packages/runtime`.
4. Keep product behavior in the owning application/capability package and generic operation behavior in platform packages.
5. Use package-root imports and deliberate public subpaths. Do not import another package's implementation files.
6. Install the npm workspace dependency graph once from the repository root before running tests or platform operations.
7. Run only the package validation group or operation selected by the author. There are no automatic package-validation runs on PR commits or pushes to `main`.
8. Update the authoritative architecture, CLI or operations documentation when contracts change. Treat environment selection, output capture and result destinations as global `cw` options; use `--env-file` for required files and `--env-file-if-present` for files that may be absent in CI.
9. Use one consolidated commit and a PR against `main`. Never merge without explicit approval.

Applications own their Worker and deployment lifecycle. Platform packages execute declared operations, providers implement infrastructure-specific behavior, and runtime remains request-time composition only.
