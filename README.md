# Creator Workspace Kit

A package-based platform for independently built and deployed applications.

## Package layout

- `packages/apps/` contains independently deployable applications.
- `packages/capabilities/` contains reusable, provider-neutral application capabilities.
- `packages/providers/` contains infrastructure-specific and host-service implementations.
- `packages/platform/` contains operation contracts, build, deployment, testing, migrations and the `cw` CLI.
- `packages/runtime/` composes application capabilities and request-time provider services.

Each application owns its product code, dependencies, build, tests, deployment configuration and migrations. The platform executes declared operations; providers implement infrastructure behavior.

## Applications

- Idea Garden
- Identity Hub

Each application is independently deployed as a Cloudflare Worker with separate Preview and Production profiles.

## Development

Read [Agent instructions](AGENTS.md), [Creator Workspace package architecture](docs/CREATOR_WORKSPACE_ARCHITECTURE.md), [Package-based applications](docs/PACKAGE_BASED_APPLICATIONS.md), [Platform operations](docs/PLATFORM_OPERATIONS.md) and [Application-owned data](docs/DATA.md) before changing platform contracts or workflows.

All repository changes go through task branches and pull requests.
