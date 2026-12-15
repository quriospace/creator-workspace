# Project Worker deployment

Each project owns static `wrangler.jsonc` Production and `wrangler.preview.jsonc` Preview configs. The root workspace selects exactly one project, prepares its pinned capability closure and source, builds its application, and generates its one-project runtime registry. The platform package receives explicit paths and identity, assembles the standalone Worker, validates the artifact, and runs Wrangler. It does not discover the workspace, infer project identity from the current directory, or execute root scripts.

## Responsibility split

Root owns project discovery/selection, source preparation, capability resolution and compilation, application build orchestration, and runtime-registry generation. Platform owns Worker packaging, complete artifact-tree preflight, packaged artifact policy validation, deployment config/path validation, Wrangler environment/command handling, deploy, and Preview cleanup. Project Wrangler configs are copied unchanged; there is no config generator.

## Public commands and APIs

Project scripts delegate to root orchestration or the public platform API. Workflows invoke public platform CLI binaries, never package-internal files.

- `platform:build:worker:preview --config <file>`
- `platform:build:worker:production --config <file>`
- `platform:validate:worker:artifact --config <file>`
- `platform:deploy:worker:preview --config <file>`
- `platform:deploy:worker:production --config <file>`
- `platform:delete:worker:preview --config <file>`

The public APIs are `@creator-workspace/platform/deployment/preview` and `@creator-workspace/platform/deployment/production`.

## Path semantics

Programmatic APIs require absolute path values and reject relative paths. CLI config file arguments are located relative to the caller when supplied relatively; relative path values inside the config file resolve against the config file's directory. This gives CLI callers a portable config contract while ensuring the underlying API receives only absolute paths.

The Worker entrypoint imports the root-generated registry at its fixed source-relative import. The platform builder bundles that supplied entrypoint; it does not accept a redundant registry path or generate registry contents.

## Operational controls

Preview uses PR-scoped deployment identity and Development-only secrets. Production is dispatched from main with explicit confirmation and protected GitHub environment approval. Credentialed workflows check out trusted code, validate the downloaded artifact before deployment, and do not execute scripts or configs from the untrusted artifact except the explicitly validated project Wrangler JSON configs.
