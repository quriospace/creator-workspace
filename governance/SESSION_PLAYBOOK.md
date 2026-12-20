# Session playbook

1. Read AGENTS.md and the relevant package README and contracts.
2. Identify the owning package under packages/apps, packages/capabilities, packages/providers, packages/platform, packages/runtime or packages/tools.
3. Keep product behavior in the owning package and generic lifecycle behavior in platform packages.
4. Update the package's creatorWorkspaceValidation declaration when its validation scripts or external protected files change.
5. Run the relevant must, browser or all validation tier through the authorized GitHub workflow. Do not infer success from skipped checks.
6. Update the authoritative architecture or operations documentation when contracts change.
7. Use one consolidated commit and a PR against main. Never merge without explicit approval.

The former projects/ workspace, root Worker, Home portfolio and project release-tag flow are retired. Do not restore them for compatibility. Each application owns its Worker and deployment lifecycle.
