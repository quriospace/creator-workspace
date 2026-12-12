# Creator Workspace Platform Contract v5

## Layers

- **Platform:** provider-neutral API contracts, runtime composition and shared services; `/api/platform/*`.
- **Capability:** independently versioned reusable functionality, client packages/UI, server logic, services, build artifacts and declared capability dependencies; `/api/capabilities/<id>/*`.
- **Project:** complete independent application owning UI, domain/data logic, assets, tests, dependencies, build command and optional APIs; `/api/projects/<id>/*`.
- **Hosting adapter:** provider-specific entry point, asset serving and bindings. Cloudflare Workers Static Assets is the current adapter.

Projects and capabilities are both first-class versioned release units. Projects consume capabilities; capabilities may consume other capabilities. Neither may depend on another project or import another unit's implementation through relative source paths.

## Release and dependency contract

Projects use tags `project/<id>/v<version>`; capabilities use `capability/<id>/v<version>`. Both require a manifest, changelog, append-only release request and immutable tag. Project and capability manifests pin direct capability dependencies by ID, version and exact tag. Production resolves the full dependency closure from those immutable tags. Preview uses the prospective PR merge source and validates the same pins.

A runtime currently selects one version per capability ID. Conflicting version pins fail validation rather than being silently resolved.

## Build boundary

A capability is built independently into `_build/capabilities/<id>/`. Its server entry is bundled into a private runtime module; an optional client package is staged for project package resolution. A project builds independently from its own source into `_build/projects/<id>/`, with its UI, manifest and optional self-contained `server.js`.

Preview and Production have separate source-selection/preparation steps. Both normalize selected source into generated `_src/`, build capabilities before projects, then assemble public project assets, the selected project catalogue and one Worker into `_site/`. The workspace assembler does not compile project source. Generated directories are not sources of truth.

## Home project and routing

`home` is an ordinary registered project. It has its own UI, API, build command, Preview build, release tags and portfolio selection. Its public route is `/`; other projects use `/projects/<id>/` by default. Home has no build-time dependency or special runtime handling: its manifest declares `/`, and the generic project build and asset router serve it. If Home is excluded from the Production portfolio, `/` may return 404; the runtime does not silently include it or choose a replacement.

Home obtains its display model from its own API at `/api/projects/home/`. The API currently returns hard-coded sample content in both build types and the catalogue generated from selected project artifacts.

## Build-type contract

The common build pipeline explicitly supplies `preview` or `production`. Every project server API receives `buildType` in its typed request context; client builds receive `VITE_BUILD_TYPE`. Projects own any build-type-dependent behaviour. Project APIs can also read the selected project catalogue from the same context.

The build type is an application mode, not a privacy/data-source mechanism. Supabase account separation remains the data boundary; data privacy and source-channel integration are separate follow-up work.

## Runtime and deployment

One workspace Worker serves platform, active capability and project APIs plus static project assets. The runtime reserves `GET /api/platform/health` and `GET /api/projects/<id>/health`. Server modules are bundled privately and never copied into public assets.

Preview builds the exact prospective PR merge commit. The credentialed deployment job uses trusted tooling/config only and does not execute PR-controlled build scripts with Cloudflare credentials. Production uses immutable project and capability release tags plus the portfolio selection.

The official Cloudflare Playwright MCP is included as a developer endpoint in every isolated PR Preview Worker for ChatGPT integration; it is not a project capability or Production service.
## Runtime service lifecycle

The Worker creates its API handler once per isolate. The first request initializes the capability dependency graph and each active capability's services once; the resulting composition is cached for that handler isolate. Capability service factories receive only isolate-stable bindings, build type, project catalogue and dependency services. They must not capture a Request or execution context. Route handlers receive a fresh request context on every invocation; request-specific data and mutable state belong in that handler/request scope, not in cached service construction.

## AI capability

The optional educational AI capability has ID `ai` and is consumed through the versioned `@creator-workspace/ai` client package. Its server module is composed by the shared runtime and owns Cloudflare Workers AI access. Production remains disabled. PR Preview enables AI by default through trusted configuration and a dedicated Preview-only rate-limit namespace shared across PRs; the endpoint is public and the limiter is not authentication or a global spend cap. See [AI standard](AI_STANDARD.md).
