# Creator Workspace

A package-based platform for independently built and deployed applications.

## Package layout

- `packages/apps/` — independently deployable applications.
- `packages/capabilities/` — reusable, provider-neutral application capabilities.
- `packages/integrations/` — cross-application integration libraries such as identity.
- `packages/providers/` — infrastructure-specific and host-service implementations.
- `packages/platform/` — contracts, registry, validation, orchestration, build, deployment, migrations and the `cw` CLI.
- `packages/runtime/` — request-time composition of application capabilities and host services.

Applications own product behavior, dependencies, builds, tests, deployment declarations and migrations. Platform packages execute declared operations; providers implement infrastructure behavior. Runtime request composition remains separate from platform operations.

## Developing with ChatGPT or another agent

Start with AGENTS.md, then inspect the owning package, its README, public exports and declared validation checks. Use one task branch and one consolidated commit per task. Keep implementation, tests and documentation together. The session playbook (governance/SESSION_PLAYBOOK.md) describes the expected task flow and approval boundaries.

The canonical repository validation command is `npm run validate`. It runs the root integration tests and then complete registered-workspace validation through the same command; no second workspace-validation alias is needed. Narrower package and app scopes remain available through the `cw` CLI. The GitHub command workflow executes the requested command without silently adding root tests; use `npm run validate` when both root tests and workspace validation are required.

The complete `cw` CLI is available from the repository root after `npm ci`. The root `cw` script is a thin pass-through; invoke any command through `npm run cw -- <command> ...` (for example, `npm run cw -- apps list`, `npm run cw -- validate packages` or `npm run cw -- workspaces prepare`). Global options such as `--env-file-if-present`, `--output-dir` and `--result-file` work before or after the command (for example, `npm run cw -- --env-file-if-present .env.preview workflow deploy --app idea-garden --profile preview`). This avoids maintaining root aliases for commands already exposed by the CLI. The `deploy:idea-garden` and `deploy:identity-hub` shortcuts run the full Preview deploy-and-live-verify workflow, not just the low-level deploy operation.

## Applications

- Identity Hub
- Idea Garden

Each application is independently deployed as a Cloudflare Worker with separate Preview and Production profiles.

## Documentation

Start with the [documentation index](docs/README.md) for the recommended reading order and authoritative guide by topic. The [package architecture guide](docs/CREATOR_WORKSPACE_ARCHITECTURE.md) is the source of truth for package ownership, platform separation and change placement.

- [Package architecture](docs/CREATOR_WORKSPACE_ARCHITECTURE.md) — package responsibilities, dependency direction and extraction rules.
- [CLI reference](docs/CLI.md) — complete commands, options and examples.
- [Package distribution](docs/PACKAGE_DISTRIBUTION.md) — package structure, public exports and extraction validation.
- [Platform operations](docs/PLATFORM_OPERATIONS.md) — artifacts, operation results and provider execution.
- [Platform events](docs/PLATFORM_EVENTS.md) — event envelope, lifecycle names, producer/consumer ownership and observability.
- [Workflow orchestration](docs/PLATFORM_ORCHESTRATION.md) — application registry, operation sequencing, validation and GitHub command boundaries.
- [Application-owned data](docs/DATA.md) — data ownership and migration semantics.
- [Central identity](docs/IDENTITY.md) — shared authentication and session architecture.
- [Application AI](docs/AI.md) — AI capability, provider and Idea Garden implementation.
- [Turnstile](docs/TURNSTILE.md) — anti-abuse challenge flow and configuration.
- [Consumer setup](governance/CONSUMER_SETUP.md) — create and configure an application package.
- [GitHub command workflows](docs/GITHUB_WORKFLOWS.md) — trigger behavior, trusted workflow revisions, job permissions, artifact handoff and credential boundaries.
- [Testing and validation](governance/TESTING.md) — validation scopes, required checks, tags and package tests.
- [Versioning](governance/VERSIONING.md) — package and interface compatibility rules.
- [Session playbook](governance/SESSION_PLAYBOOK.md) — task execution and documentation practices.

Run `npm run clean` to remove generated build, Wrangler, application metadata and root observability output for both apps. Run `npm test` for root-level checks or `npm run validate` for root tests followed by platform-owned workspace validation. Deploy and live-verify an individual Preview app with `npm run deploy:idea-garden` or `npm run deploy:identity-hub`. These commands load `.env.preview` when present and also accept CI-provided environment variables when the file is absent. Root operational entry points live directly under `scripts/` and invoke the installed `@creator-workspace/platform-cli` `cw` executable. GitHub-only workflow adapters live under `.github/actions/`. The generic `scripts/runner.mjs` executes any declared root npm script and writes a canonical result envelope for local or workflow use (`npm run command -- npm run <script>`). The `scripts/step-sequence-runner.mjs` owns ordered step execution, redacted step logs, continue-after-failure summaries, and inspection of the CLI's new observability runs; `scripts/command-options.mjs` owns shared root-shortcut option parsing and the allowlisted test environment. Run summaries are written under `.output/workspace-runs/`; CLI operation artifacts remain under `.output/runs/`. See [Platform operations](docs/PLATFORM_OPERATIONS.md).

Optional local Git helpers are documented in [tools/local/git](tools/local/git/README.md). They are developer conveniences, not platform dependencies.

All repository changes go through task branches and pull requests.
