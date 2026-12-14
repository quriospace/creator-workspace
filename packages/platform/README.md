# @creator-workspace/platform

Private, unpublished package owning Cloudflare Worker artifact assembly, trusted validation, and Wrangler deployment.

## Boundary

The root workspace owns project selection, pinned capability resolution, source preparation, application compilation, and runtime-registry generation. It passes explicit artifact and source paths to this package. Platform code does not discover the repository root, infer a project from the current directory, read workspace manifests, or execute root scripts.

## Public interfaces

- `@creator-workspace/platform/deployment/preview`
- `@creator-workspace/platform/deployment/production`
- `platform:build:worker:preview --config <json>`
- `platform:build:worker:production --config <json>`
- `platform:validate:worker:artifact --config <json>`
- `platform:deploy:worker:preview --config <json>`
- `platform:deploy:worker:production --config <json>`
- `platform:delete:worker:preview --config <json>`

CLI config paths are resolved relative to the config file, never the caller's current directory. Programmatic APIs receive explicit config objects. Project build commands delegate to root-owned orchestration. Project Wrangler configs remain static and are copied unchanged.

Credentialed workflows use trusted checkout code, validate the downloaded artifact, then invoke deployment with explicit config. Production requires main and explicit confirmation. GitHub environment protection remains authoritative.

The package remains private and unpublished until distribution and provenance policy is approved.
