# @creator-workspace/platform

Private, unpublished platform package. This is the first package boundary in the package-first re-architecture.

## Current distribution boundary

The package is a local workspace package and is intentionally not published. Project deployment commands therefore require a checkout of this repository. Project application builds remain independently runnable from each project's declared dependencies; only platform deployment orchestration requires the workspace.

## Public entrypoints

- `@creator-workspace/platform/deployment/preview`: Preview-only build and deployment API.
- `@creator-workspace/platform/deployment/production`: Production-only build and deployment API.

Preview and Production have separate APIs, package-provided CLI binaries, environment contracts, and Wrangler operations. Project manifests invoke package binaries by name rather than depending on repository-relative script paths. The package exposes `creator-platform-build-preview`, `creator-platform-build-production`, `creator-platform-deploy-preview`, `creator-platform-deploy-production`, and `creator-platform-delete-preview`. Shared implementation lives under `src/internal` and is not exported. There is no public generic environment switch.

## Project commands

Each project exposes:

- `npm run build:worker:preview`
- `npm run deploy:preview`
- `npm run build:worker:production`
- `npm run deploy:production`

Build commands run from the selected project directory and require no Cloudflare credentials. Deployment commands consume an already-built artifact and must run only in a trusted workflow. The Preview deploy step consumes a validated artifact; the Production deploy step additionally requires `GITHUB_REF=refs/heads/main` and `CONFIRM_PRODUCTION=true`.

The package does not grant credentials or replace GitHub environment protection. PR-controlled build scripts must never run in a credentialed deployment job.

## Versioning

The package has its own semver version. It remains private and unpublished until a distribution and provenance policy is approved. Projects must not declare a registry dependency on it yet.
