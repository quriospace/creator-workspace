# Independent project deployment

**Status:** Implementation in progress on PR #51  
**Scope:** One selected project per deployment run. Workspace integration deployments remain separate.

## Architecture

Each project owns its deployment commands in its own `package.json`. The commands delegate to the private local `@creator-workspace/platform` package. The platform package owns reusable deployment mechanics and bundles the shared platform Worker runtime into the selected project's Worker. Project application code does not import the workspace Worker or platform runtime implementation.

The package is intentionally unpublished. Deployment commands currently require a Creator Workspace checkout. A project's ordinary build remains independent and uses only its declared project dependencies. Publishing and standalone deployment distribution are deferred until a package registry, provenance, and compatibility policy are approved.

## Public API boundaries

- Preview: `@creator-workspace/platform/deployment/preview` and `creator-platform-preview`.
- Production: `@creator-workspace/platform/deployment/production` and `creator-platform-production`.

There is no public `environment: "preview" | "production"` switch. Shared implementation is private under `src/internal`. Preview and Production have distinct source-selection, authorization, configuration, and Wrangler operations.

## Build and deployment contract

- Every project deployment run selects exactly one project.
- Preview source is the selected project's current PR merge source and its pinned capability dependency closure.
- Production source is the selected project's immutable release tag and its pinned capability dependency closure. The project must be in `releases/portfolio.json`.
- The platform runtime and selected capability server modules are bundled into that project's Worker. Static assets and private server modules remain separate.
- Project Worker deployment does not depend on the workspace Worker.
- Workspace Preview and Production continue to serve as integration deployments and are not project deployment aliases.

## Security

Project deployment commands do not grant themselves credentials. GitHub trusted workflows and protected environments remain the authorization boundary. PR-controlled build steps run without Cloudflare credentials; credentialed deployment consumes validated artifacts and trusted configuration. Production requires the protected Production environment, main-branch source, and explicit confirmation.

## Deferred

- Publishing the package to npm or another registry.
- Independent package repositories consuming the platform package.
- Splitting the initial platform package into multiple published packages.
- Automated package provenance and registry release workflows.


## Initial implementation package

The first implementation uses one private modular package, `@creator-workspace/platform`, rather than multiple independently versioned packages. Its Preview and Production deployment entrypoints are distinct. The package remains unpublished; deployment commands require this workspace checkout while application builds remain independent. Package extraction and publication are deferred until a distribution and provenance policy is approved.
