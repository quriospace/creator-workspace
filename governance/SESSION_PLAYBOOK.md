# Session playbook

1. Read `AGENTS.md` and the relevant package README and contracts.
2. Identify the owning package under `packages/apps`, `packages/capabilities`, `packages/providers`, `packages/platform` or `packages/runtime`.
3. Keep product behavior in the owning application/capability package and generic operation behavior in platform packages.
4. Update package tests and the package-platform validation workflow when adding packages or changing shared integration behavior.
5. Run relevant package tests and application operations. Treat GitHub Actions checks as authoritative for workflow and deployment gates; do not infer success from skipped checks.
6. Update the authoritative architecture or operations documentation when contracts change.
7. Use one consolidated commit and a PR against `main`. Never merge without explicit approval.

Applications own their Worker and deployment lifecycle. Platform packages execute declared operations, and providers implement infrastructure-specific behavior.
