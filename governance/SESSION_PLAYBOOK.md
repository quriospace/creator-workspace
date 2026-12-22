# Session playbook

1. Read `AGENTS.md` and the relevant package README and contracts.
2. Identify the owning package under `packages/apps`, `packages/capabilities`, `packages/providers`, `packages/platform` or `packages/runtime`.
3. Keep product behavior in the owning application/capability package and generic operation behavior in platform packages.
4. Use package-root imports and deliberate public subpaths. Do not import another package's implementation files.
5. Install the npm workspace dependency graph once from the repository root before running tests or platform operations.
6. Run only the package validation group or operation selected by the author. There are no automatic package-validation runs on PR commits or pushes to `main`.
7. Update the authoritative architecture, CLI or operations documentation when contracts change.
8. Use one consolidated commit and a PR against `main`. Never merge without explicit approval.

Applications own their Worker and deployment lifecycle. Platform packages execute declared operations, providers implement infrastructure-specific behavior, and runtime remains request-time composition only.
