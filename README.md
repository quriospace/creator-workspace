# Creator Workspace Kit

A package-based platform for independently built and deployed applications.

## Package layout

- `packages/apps/` — independently deployable applications.
- `packages/capabilities/` — reusable, provider-neutral application capabilities.
- `packages/providers/` — infrastructure-specific and host-service implementations.
- `packages/platform/` — operation contracts, build, deployment, testing, migrations and the `cw` CLI.
- `packages/runtime/` — request-time composition of application capabilities and host services.

Applications own product behavior, dependencies, builds, tests, deployment declarations and migrations. Platform packages execute declared operations; providers implement infrastructure behavior. GitHub Actions owns source authorization, protected environments, concurrency and credential delivery.

## Applications

- Identity Hub
- Idea Garden

Each application is independently deployed as a Cloudflare Worker with separate Preview and Production profiles.

## Documentation

- [Agent instructions](AGENTS.md) — repository-wide contributor rules and security boundaries.
- [Package architecture](docs/CREATOR_WORKSPACE_ARCHITECTURE.md) — package responsibilities, contracts and runtime composition.
- [Platform operations](docs/PLATFORM_OPERATIONS.md) — CLI, artifacts, operation results and provider execution.
- [Application-owned data](docs/DATA.md) — data ownership and migration semantics.
- [Central identity](docs/IDENTITY.md) — shared authentication and session architecture.
- [Application AI](docs/AI.md) — AI capability, provider and Idea Garden implementation.
- [Turnstile](docs/TURNSTILE.md) — shared anti-abuse challenge flow and configuration.
- [Consumer setup](governance/CONSUMER_SETUP.md) — create and configure an application package.
- [GitHub Actions operations](governance/GITHUB_WORKFLOW.md) — workflow triggers, authorization and environment procedures.
- [Package validation](governance/TESTING.md) — automated and local validation.
- [Session playbook](governance/SESSION_PLAYBOOK.md) — task execution and documentation practices.

Optional local Git helpers are documented in [tools/local/git](tools/local/git/README.md). They are developer conveniences, not CI or platform dependencies.

All repository changes go through task branches and pull requests.
