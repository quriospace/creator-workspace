# Creator Workspace Kit

Agent-first GitHub template for independent creator applications and reusable capabilities. The target application model is package-based: apps own product code, build scripts, tests and migrations; platform packages execute declared operations; providers implement infrastructure adapters; runtime composes request-time capabilities.

Read [Creator Workspace package architecture](docs/CREATOR_WORKSPACE_ARCHITECTURE.md), [Platform operations](docs/PLATFORM_OPERATIONS.md), [Application-owned data](docs/DATA.md) and [Package-based applications](docs/PACKAGE_BASED_APPLICATIONS.md).

## Package-based application system

- `packages/apps/` contains independent applications.
- `packages/platform/` contains contracts, build, deployment, testing, migrations and CLI packages.
- `packages/runtime/` composes capabilities at request time.
- `packages/capabilities/` contains reusable application features.
- `packages/providers/` contains infrastructure and host-service adapters.

Applications expose `cw` operations through their own npm scripts. Preview maps to Development resources; Production uses a separate protected GitHub Environment. Database migrations are explicit plan/apply operations.

## Legacy workspace project pipeline

The existing `projects/`, `capabilities/`, `platform/`, `scripts/`, `schemas/`, `kit/` and `releases/` pipeline remains separate during migration. Its workflows and operational procedures are documented in the legacy governance files. Package applications do not need to adopt its project registry, portfolio catalogue or shared-Worker conventions.
