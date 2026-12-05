# Creator Workspace Platform Contract v3

## Layers

- **Platform:** provider-neutral API contracts, runtime composition and shared services; `/api/platform/*`.
- **Capability:** independently versioned reusable functionality, client packages/UI, server logic, services and declared dependencies; `/api/capabilities/<id>/*`.
- **Project:** complete independent application owning UI, domain/data logic, assets, tests, dependencies, build command and optional APIs; `/api/projects/<id>/*`.
- **Hosting adapter:** provider-specific entry point, asset serving and bindings. Cloudflare Workers Static Assets is the current adapter, not the application architecture.

Projects must not depend on other projects or import capability implementation files through relative paths. They consume versioned capability packages and declared server services. The workspace may resolve a local capability package during its own build, but the project's imports and package contract remain unchanged.

## Project portability and build boundary

A project is independently buildable from its own repository root using its own package manifest, dependencies and build command. Its build produces a portable `dist/` artifact containing static UI, the project manifest and an optional self-contained server module. The artifact has no dependency on the workspace directory layout.

The workspace assembler selects project artifacts, combines their public UI with platform and capability runtime modules, generates the route registry and deploys one application runtime. It does not compile project source. Preview builds all registered projects; Production builds only immutable portfolio-selected releases. Both use the same project build command and artifact contract.

## Runtime and deployment

One workspace Worker serves platform, active capability and project APIs plus static portfolio/project assets. There is no Worker/deployment per project. Cloudflare-specific code stays in `src/worker.ts` and Wrangler config. The runtime reserves `GET /api/platform/health` and `GET /api/projects/<id>/health`.

Preview builds the exact prospective PR merge commit, then assembles the produced project artifacts and runtime. The credentialed deployment job uses trusted tooling/config only and never executes PR-controlled build scripts/dependencies with Cloudflare credentials. Preview uses Development public settings and synthetic data only.

Remote Playwright MCP is a separate optional developer tool, not an application capability. Supabase is an optional versioned client capability; each project owns its Supabase client configuration.
