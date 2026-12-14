# @creator-workspace/platform

Private, unpublished platform package. This is the first package boundary in the package-first re-architecture.

## Current distribution boundary

The package is a local workspace package and is intentionally not published. Project deployment commands therefore require a checkout of this repository. Project application builds remain independently runnable from each project's declared dependencies; only platform deployment orchestration requires the workspace.

## Public entrypoints

- `@creator-workspace/platform/deployment/preview`: Preview-only build and deployment API.
- `@creator-workspace/platform/deployment/production`: Production-only build and deployment API.

Preview and Production have separate APIs, package-provided CLI binaries, environment contracts, and Wrangler operations. Project manifests invoke package binaries by name rather than depending on repository-relative script paths. The package exposes `platform:build:preview`, `platform:build:production`, `platform:deploy:preview`, `platform:deploy:production`, and `platform:delete:preview`. It also owns `scripts/build-project-worker.mjs` (single-project Worker assembly), `scripts/validate-project-worker-artifact.mjs` (trusted artifact validation), and their tests under `tests/`. Shared implementation lives under `src/internal` and is not exported. There is no public generic environment switch.

## Project commands

Each project exposes:

- `npm run build:preview`
- `npm run deploy:preview`
- `npm run build:production`
- `npm run deploy:production`

Each invocation selects exactly one project. The platform builder rejects zero or multiple selected projects and assembles exactly one Cloudflare Worker artifact. Each project owns checked-in `wrangler.jsonc` and `wrangler.preview.jsonc` files. The platform build copies these configs into the artifact without generating or rewriting them. The trusted deploy validator checks their fields and bindings against the project identity and environment policy. Build commands run from the selected project directory and require no Cloudflare credentials. Deployment commands consume an already-built artifact and must run only in a trusted workflow. Credentialed workflows invoke the platform deploy binaries directly from the trusted workspace checkout; they never execute PR-controlled project scripts. The Preview deploy step consumes a validated artifact; the Production deploy step additionally requires `GITHUB_REF=refs/heads/main` and `CONFIRM_PRODUCTION=true`.

The package does not grant credentials or replace GitHub environment protection. PR-controlled build scripts must never run in a credentialed deployment job.

## Versioning

The package has its own semver version. It remains private and unpublished until a distribution and provenance policy is approved. Projects must not declare a registry dependency on it yet.
