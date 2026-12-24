# Creator Workspace

A package-based platform for independently built and deployed applications.

## Package layout

- `packages/apps/` — independently deployable applications.
- `packages/capabilities/` — reusable, provider-neutral application capabilities.
- `packages/integrations/` — cross-application integration libraries such as identity.
- `packages/providers/` — infrastructure-specific and host-service implementations.
- `packages/platform/` — contracts, registry, orchestration, build, testing, deployment, migrations and the `cw` CLI.
- `packages/runtime/` — request-time composition of application capabilities and host services.

Applications own product behavior, dependencies, builds, tests, deployment declarations and migrations. Platform packages execute declared operations; providers implement infrastructure behavior. Runtime request composition remains separate from platform operations.

## Developing with ChatGPT or another agent

Start with AGENTS.md, then inspect the owning package, its README, public exports and declared validation groups. Use one task branch and one consolidated commit per task. Keep implementation, tests and documentation together. The session playbook (governance/SESSION_PLAYBOOK.md) describes the expected task flow and approval boundaries.

The canonical local validation command is npm run validate: it runs the root integration/architecture suite, then validates every package's required must group. The GitHub command workflow applies the same root-test selection contract when explicitly asked to run cw validate packages. A direct cw validate packages command runs package validation only. GitHub workflow changes are covered by root integration tests; those tests verify the workflow contract and exercise shared root scripts, while actual Actions behavior must still be verified with a branch-scoped workflow run.

## Applications

- Identity Hub
- Idea Garden

Each application is independently deployed as a Cloudflare Worker with separate Preview and Production profiles.

## Documentation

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
- [GitHub Actions operations](governance/GITHUB_WORKFLOW.md) — manual command invocation and environment selection.
- [Testing and validation](governance/TESTING.md) — author-selected validation groups and package tests.
- [Versioning](governance/VERSIONING.md) — package and interface compatibility rules.
- [Session playbook](governance/SESSION_PLAYBOOK.md) — task execution and documentation practices.

Run `npm run clean` to remove generated build, Wrangler, application metadata and root observability output for both apps. Run `npm test` for root-level checks or `npm run validate` for root tests followed by validation of all packages. Deploy and live-verify an individual Preview app with `npm run deploy:idea-garden` or `npm run deploy:identity-hub`. These commands use `.env.preview`. Root operational entry points live directly under `scripts/` and invoke the installed `@creator-workspace/platform-cli` `cw` executable. GitHub-only workflow adapters live under `.github/scripts/`. The flat `scripts/runner.mjs` retains the useful outer runner flow: redacted step logs, stop-on-failure summaries, and inspection of the CLI's new observability runs. Run summaries are written under `.output/workspace-runs/`; CLI operation artifacts remain under `.output/runs/`. See [Platform operations](docs/PLATFORM_OPERATIONS.md).

Optional local Git helpers are documented in [tools/local/git](tools/local/git/README.md). They are developer conveniences, not platform dependencies.

All repository changes go through task branches and pull requests.
