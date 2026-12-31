# Documentation index

This index is the entry point for maintainers, contributors and fresh ChatGPT/agent sessions. Start here when you need to understand the workspace before making a change.

## Recommended reading order

1. [Workspace and agent instructions](../AGENTS.md) — safety, task workflow, package ownership summary and required session reading.
2. [Package architecture](CREATOR_WORKSPACE_ARCHITECTURE.md) — authoritative responsibility boundaries, dependency direction, runtime/platform separation, package placement decision table and extraction model.
3. The relevant package's `README.md`, `package.json`, public exports and tests — the local contract for the code being changed.
4. [Session playbook](../governance/SESSION_PLAYBOOK.md) — repeatable workflow for agent-assisted changes.

## Architecture and package boundaries

- [Creator Workspace package architecture](CREATOR_WORKSPACE_ARCHITECTURE.md) — what belongs in applications, capabilities, integrations, providers, runtime and each platform layer; what must not cross those boundaries.
- [Workspace model](WORKSPACES.md) — current multi-workspace discovery, application resolution, safe source materialization and independent dependency ownership.
- [Package distribution and extraction](PACKAGE_DISTRIBUTION.md) — package layout, public exports, dependency rules, packing and consumer-fixture validation.
- [Workflow orchestration](PLATFORM_ORCHESTRATION.md) — registry/orchestration responsibilities, operation sequencing, validation and GitHub adapter boundary.
- [Platform operations](PLATFORM_OPERATIONS.md) — operation contracts, artifacts, results, providers and execution lifecycle.
- [Platform events](PLATFORM_EVENTS.md) — event contract, lifecycle naming, producer/consumer ownership and optional observability.

## Developer interfaces and validation

- [CLI reference](CLI.md) — public `cw` commands, options and examples.
- [Testing and validation](../governance/TESTING.md) — validation scopes, required checks, tags and local validation expectations.
- [GitHub command workflows](GITHUB_WORKFLOWS.md) — workflow entry points, revision selection and environment boundaries.
- [Consumer setup](../governance/CONSUMER_SETUP.md) — adding an application and declaring its dependencies and operations.
- [Session playbook](../governance/SESSION_PLAYBOOK.md) — agent session procedure and change discipline.

## Domain and application guides

- [Identity](IDENTITY.md) — shared identity capability, provider and session ownership.
- [Data](DATA.md) — application-owned data and migration semantics.
- [AI](AI.md) — AI capability, provider and application implementation.
- [Turnstile](TURNSTILE.md) — anti-abuse challenge integration and configuration.
- [Versioning](../governance/VERSIONING.md) — package and interface compatibility rules.

## Documentation ownership

The architecture guide is authoritative for package placement and cross-package boundaries. A package README is authoritative for that package's public API and local responsibility. The CLI guide is authoritative for commands. `GITHUB_WORKFLOWS.md` is the single technical reference for GitHub Actions triggers, trusted revisions, job permissions, artifacts and credential boundaries. Governance documents cover contributor policy and procedures; they do not duplicate implementation details. Operations/events/orchestration guides own their respective platform contracts. Update the relevant source document when behavior changes, then keep this index and the root README links aligned.
