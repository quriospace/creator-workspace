# Creator Workspace Platform Contract v4

## Layers

- **Platform:** provider-neutral API contracts, runtime composition and shared services; `/api/platform/*`.
- **Capability:** independently versioned reusable functionality, client packages/UI, server logic, services and declared dependencies; `/api/capabilities/<id>/*`.
- **Project:** complete independent application owning UI, domain/data logic, assets, tests, dependencies, build command and optional APIs; `/api/projects/<id>/*`.
- **Hosting adapter:** provider-specific entry point, asset serving and bindings. Cloudflare Workers Static Assets is the current adapter.

Projects must not depend on other projects or import capability implementation files through relative paths. They consume versioned capability packages and declared server services.

## Project portability and build boundary

A project builds independently from its own repository root. Its build emits a portable `dist/` artifact containing its UI, manifest and optional self-contained `server.js`. The workspace assembler consumes artifacts only; it does not compile project source.

Preview and Production have separate source-selection/preparation steps. Preview stages all registered projects; Production stages only immutable releases selected by `portfolio/portfolio.json`. Both then use the same pipeline:

1. Normalize selected source into generated `_src/`.
2. Build each selected project into `_build/projects/`.
3. Assemble public project assets, the selected project catalogue and one Worker into `_site/`.

These directories are generated outputs, not sources of truth.

## Home project and routing

`home` is an ordinary registered project. It has its own UI, API, build command, Preview build, release tags and portfolio selection. Its public route is `/home/`; other projects use `/projects/<id>/`. The only home-specific runtime behaviour is redirecting `/` to `/home`. If Home is excluded from the production portfolio, that route may return 404; the runtime does not silently include it or choose a replacement.

Home obtains its display model from its own API at `/api/projects/home/`. The API currently returns hard-coded sample content in both build types and the catalogue generated from selected project artifacts.

## Build-type contract

The common build pipeline explicitly supplies `preview` or `production`. Every project server API receives `buildType` in its typed request context; client builds receive `VITE_BUILD_TYPE`. Projects own any build-type-dependent behaviour. Project APIs can also read the selected project catalogue from the same context.

The build type is an application mode, not a privacy/data-source mechanism. Supabase account separation remains the data boundary; data privacy and source-channel integration are separate follow-up work.

## Runtime and deployment

One workspace Worker serves platform, active capability and project APIs plus static project assets. The runtime reserves `GET /api/platform/health` and `GET /api/projects/<id>/health`. Server modules are bundled privately and never copied into public assets.

Preview builds the exact prospective PR merge commit. The credentialed deployment job uses trusted tooling/config only and does not execute PR-controlled build scripts with Cloudflare credentials. Production uses immutable release tags and the portfolio selection.

Remote Playwright MCP remains a separate optional developer tool, not an application capability.
