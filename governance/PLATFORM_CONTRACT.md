# Creator Workspace Platform Contract v6

## Layers

- **Platform package:** reusable deployment orchestration and artifact validation utilities. Initial package: private local `@creator-workspace/platform`, with separate Preview and Production APIs. Provider-neutral runtime contracts and runtime composition remain in the platform runtime source until deliberately migrated into package exports.
- **Platform runtime:** reusable request routing, capability composition, security gates and contracts. It is bundled into each independent project Worker where required.
- **Capability:** independently versioned reusable functionality, client packages/UI, server logic, services, build artifacts and declared capability dependencies.
- **Project:** complete independent application owning UI, domain/data logic, assets, tests, dependencies, build command and optional APIs.
- **Hosting adapter:** provider-specific entry point, asset serving and bindings. Cloudflare Workers Static Assets is the current adapter.

Projects do not import the workspace Worker or platform runtime implementation from application source. A project Worker build bundles the required platform runtime modules and only that project's server API and pinned capability server dependency closure.

## Package contract

The first platform package is a modular package with explicit public exports. Preview exports `buildPreview`, `deployPreview`, and `deletePreview`; Production exports `buildProduction` and `deployProduction`. Their private implementation uses a shared mode-parameterized helper under `src/internal`, with mode-specific artifact operations exported only to the deployment modules. It is private and unpublished for now. Preview and Production deployment APIs are separate public entrypoints; shared implementation is private. Do not add a generic public environment switch. Separate packages may be extracted later when independent versioning, ownership, dependency footprint, or release cadence justify them.

Projects own `build:preview`, `build:production`, `deploy:preview` and `deploy:production` scripts. They delegate to root orchestration; root invokes the explicit `platform:build:worker:preview`, `platform:build:worker:production`, `platform:deploy:worker:preview` and `platform:deploy:worker:production` commands. Deployment commands currently require a Creator Workspace checkout. Project application builds remain independently runnable and do not require the platform package.

## Release and dependency contract

Projects use tags `project/<id>/v<version>`; capabilities use `capability/<id>/v<version>`. Both require a manifest, changelog, append-only release request and immutable tag. Project and capability manifests pin direct capability dependencies by ID, version and exact tag. Production resolves the full dependency closure from those immutable tags. Preview uses the prospective PR merge source and validates the same pins.

A runtime currently selects one version per capability ID. Conflicting version pins fail validation rather than being silently resolved.

## Build boundary

All workspace-generated files live under `_output/`, with path definitions centralized in `scripts/build-output-paths.mjs`. Prepared project/capability sources and generated registries live under `_output/source/`; isolated project build workspaces are temporary children of `_output/source/workspaces/`. Capabilities compile into `_output/compiled/capabilities/<id>/`; application builds write directly into `_output/compiled/projects/<id>/`. The application build scripts accept `PROJECT_BUILD_OUTPUT_DIR` and retain `dist/` only as their standalone default. Site composition copies only public files into `_output/site/`; project Worker assembly is written by the platform package into `_output/deployment/<project-id>/`.

Every project owns static `wrangler.jsonc` and `wrangler.preview.jsonc` files; both starters scaffold them. No Worker config generator is used. Project deployment source preparation requires one project ID. Preview selects that registered project from PR source. Production selects that project's immutable release tag and rejects projects absent from the Production portfolio. Capability preparation resolves only the selected project's transitive pinned dependency closure. The generated standalone runtime registry contains only that project.

## Runtime and deployment

Every project Worker contains its own selected project API, pinned capability server modules, and bundled platform runtime. It serves that project's assets and API without calling the workspace Worker. The workspace Worker build remains a CI/local integration artifact, not a deployment target.

Preview and Production have distinct public package APIs, CLIs, configuration, and authorization checks. The package does not grant credentials. Trusted GitHub workflows and protected environments remain the deployment security boundary; PR-controlled code must never receive deployment credentials. Production requires main-branch source, explicit confirmation, and protected Production environment approval.

Workspace-wide Preview and Production deployment workflows are retired. Each deployment run targets exactly one project.
