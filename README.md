# Creator Workspace Kit

A package-based platform for independently built and deployed applications.

## Repository layout

- packages/apps: deployable applications. Each application owns its UI, Worker, tests, migrations and deployment manifest.
- packages/capabilities: reusable, provider-neutral application capabilities.
- packages/providers: infrastructure-specific implementations.
- packages/platform: contracts and operation executors for build, deployment, testing and migrations.
- packages/runtime: request-time runtime used by applications.
- packages/tools: standalone developer and platform tools that are not consumer applications.

Each package owns its validation contract in package.json. The package validation workflow supports must, browser and all variants. See governance/TESTING.md and governance/GITHUB_WORKFLOW.md.

## Applications

- Idea Garden
- Identity Hub

Each application is deployed as its own Worker. There is no root portfolio Worker or Home application.

## Preview browser automation

The Cloudflare Playwright MCP service is maintained as the standalone package under packages/tools/browser-mcp. It is Preview-only and deployed separately from consumer applications. It exposes OAuth-protected Streamable HTTP and SSE endpoints backed by Cloudflare Browser Run.

## Development

Read AGENTS.md, governance/SESSION_PLAYBOOK.md, docs/CREATOR_WORKSPACE_ARCHITECTURE.md and docs/PLATFORM_OPERATIONS.md before changing platform contracts or workflows. All repository changes go through task branches and pull requests.
