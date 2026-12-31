# Agent instructions

GitHub is the source of truth. Work on task branches and pull requests. Never commit to main, force-push, rewrite shared history or merge without explicit approval.

## Package architecture and change placement

For every new ChatGPT/agent session, read these in order before proposing package changes:

1. `AGENTS.md` (this file) for repository rules.
2. [Documentation index](docs/README.md) to locate the authoritative guides.
3. [Package architecture and responsibility boundaries](docs/CREATOR_WORKSPACE_ARCHITECTURE.md), especially **Where a change belongs** and **Boundary rules**.
4. The owning package's `README.md`, `package.json`, `src/index.mjs` and relevant tests.

Use the architecture decision table to choose the owning layer. Do not infer ownership from the caller or from the current location of similar code. In particular: applications own product behavior and declarations; capabilities own provider-neutral application services; providers own vendor/host implementations; runtime owns request-time composition only; platform packages own generic operation contracts, discovery, execution, orchestration, CLI and observability; GitHub-specific workflow behavior stays under `.github`.

## Package architecture

- Deployable applications live under `packages/apps`.
- Reusable provider-neutral capabilities live under `packages/capabilities`.
- Cross-application integration adapters that are not themselves provider-neutral application services may live under `packages/integrations`.
- Infrastructure and host-service implementations live under `packages/providers`.
- Platform contracts and operation executors live under `packages/platform`.
- Request-time composition lives under `packages/runtime`.

Applications own product code, dependencies, build scripts, tests, live-test assertions, migrations and declarative operation metadata. Platform packages own generic operation execution. Providers own infrastructure-specific behavior. Integrations own cross-application adapters/clients that compose external services; a provider-neutral application service remains a capability even when an application instantiates it outside the generic runtime.

Reusable packages expose deliberate package-root APIs through `src/index.mjs`; consumers do not import another package's implementation files. Internal dependencies use package-name semver ranges and npm workspaces, not repository-relative `file:` paths. Package installation is handled by the package manager before operations; applications and operation packages must not bootstrap or install provider dependencies during runtime.

Application manifests declare contract v2 in `package.json`. Keep credentials out of manifests, source, build output and artifacts. See [package architecture](docs/CREATOR_WORKSPACE_ARCHITECTURE.md) and [package distribution](docs/PACKAGE_DISTRIBUTION.md) for boundaries and extraction requirements.

## Development session workflow

For a new task or ChatGPT session:

1. Read this file, the root README, the relevant package README and its public contracts.
2. Inspect the current branch, PR, recent commits, existing tests and relevant workflow runs before editing.
3. Identify the owning package and its declared validation checks before changing code.
4. Make the smallest complete change, including tests and the authoritative documentation.
5. Run focused package tests first, then the applicable root and package validation sequence.
6. Record the exact commit SHA and validation evidence in the PR. Distinguish checks run locally from GitHub workflow checks and never infer a pass from an older commit.
7. Prepare one consolidated task commit and update the PR description/checklist. Do not merge or perform Production operations without explicit approval.

Use npm test for the root integration and architecture suite. Use npm run validate for the canonical local validation sequence: root tests followed by cw validate workspaces across the registered workspace graph. A direct cw validate packages or cw validate apps invocation validates only the selected scope; the GitHub command workflow runs the requested cw command without adding an unrelated root-test prerequisite.

## Validation and operations

Validation is explicit and author-invoked. Package validation is opt-in through `creatorWorkspaceValidation` in each package manifest; packages without it remain ordinary discoverable packages and are excluded from package validation. The concise empty object `{}` opts in; `checks` is optional, and `scripts.test` is inferred as required `unit-tests` only for opted-in packages. Applications retain their native contract/build checks; their optional script checks use the same declaration shape. Additional checks use flat entries with a `required` flag and optional tags. Required checks run by default; non-required checks require a matching tag or `--all`. There are no automatic validation triggers on PR commits or pushes to `main`. See [CLI reference](docs/CLI.md), [testing governance](governance/TESTING.md) and [GitHub Actions operations](docs/GITHUB_WORKFLOWS.md).

The `.github/workflows/run-command.yml` entry point handles PR comments and manual dispatch, routing `cw ...` and declared `npm run ...` commands to separate reusable workflows. The reusable workflow definitions and composite actions are loaded from trusted `main`; the caller's exact source revision is checked out separately for execution. See [GitHub workflow operations](docs/GITHUB_WORKFLOWS.md) for the trigger, permission, preparation and reporting contract.

## Security

Dependency installation and workspace preparation must not receive deployment credentials. PR-comment resolution validates the commenter and rejects fork PRs before checkout. CW deployment credentials are explicitly mapped only to the CLI execution step after the selected GitHub Environment is approved; PR-controlled code can access those credentials, so Environment approval is a credential-release boundary, not a sandbox. Production is available only through manual dispatch from `main` and the protected Production Environment. The npm reusable workflow has no deployment credentials or GitHub Environment. Migrations are explicit plan/apply operations and are never run automatically.

## Commit discipline

One assigned task or review iteration produces one consolidated commit by default. Use Git Data API tree/commit operations for multi-file changes. Never rewrite shared history. Validation is not run automatically; when the author requests a check, verify the exact GitHub Actions run and never claim unverified tests passed.
