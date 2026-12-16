# Project Worker deployment

Each project owns static \`wrangler.jsonc\` Production and \`wrangler.preview.jsonc\` Preview configs. The root workspace selects exactly one project, prepares its pinned capability closure and source, builds its application, and generates its one-project runtime registry. The platform package receives explicit paths and identity, assembles the standalone Worker, validates the artifact, and runs Wrangler. It does not discover the workspace, infer project identity from the current directory, or execute root scripts.

## Responsibility split

Root owns project discovery/selection, source preparation, capability resolution and compilation, application build orchestration, and runtime-registry generation. Platform owns Worker packaging, complete artifact-tree preflight, packaged artifact policy validation, deployment config/path validation, Wrangler environment/command handling, deploy, and Preview cleanup. Project Wrangler configs are copied unchanged; there is no config generator. Root uses \`scripts/build-project-app.mjs\` for application compilation and \`scripts/build-project-worker.mjs\` for the root-to-platform Worker hand-off. \`scripts/build-project-site.sh\` is the site composition entrypoint; \`scripts/build-site-worker.sh\` bundles the site Worker.

## Public commands and APIs

Project scripts delegate to root orchestration or the public platform API. Workflows invoke public platform CLI binaries, never package-internal files.

- \`platform:build:worker:preview --config <file>\`
- \`platform:build:worker:production --config <file>\`
- \`platform:validate:worker:artifact --config <file>\`
- \`platform:deploy:worker:preview --config <file>\`
- \`platform:deploy:worker:production --config <file>\`
- \`platform:delete:worker:preview --config <file>\`

The public APIs are \`@creator-workspace/platform/deployment/preview\` and \`@creator-workspace/platform/deployment/production\`.

## Path semantics

Programmatic APIs require absolute path values and reject relative paths. CLI config file arguments are located relative to the caller when supplied relatively; relative path values inside the config file resolve against the config file's directory. This gives CLI callers a portable config contract while ensuring the underlying API receives only absolute paths.

The Worker entrypoint imports the root-generated registry from \`_output/source/generated/\` at a fixed source-relative import. Root build paths are centralized in \`scripts/build-output-paths.mjs\`: prepared inputs and generated registries are in \`_output/source/\`, compiled project/capability artifacts are in \`_output/compiled/\`, public site assets are in \`_output/site/\`, and platform-owned Worker packages are in \`_output/deployment/<project-id>\`. The platform builder bundles that supplied entrypoint; it does not accept a redundant registry path or generate registry contents.

## Operational controls

Preview uses PR-scoped deployment identity and Development-only secrets. Production is dispatched from main with explicit confirmation and protected GitHub environment approval. Credentialed workflows check out trusted code, validate the downloaded artifact before deployment, and do not execute scripts or configs from the untrusted artifact except the explicitly validated project Wrangler JSON configs.

Production freshness is checked twice: the workflow rejects a stale dispatch before using Production credentials, then the platform deploy command fetches \`origin/main\` again after uploading and verifying all required Worker secrets. It compares that ref with \`GITHUB_SHA\` and aborts before \`wrangler deploy\` if main has advanced. Keep this in-command check immediately adjacent to the deployment call; the earlier workflow check alone does not cover time spent installing/verifying secrets.


## Standalone project catalogue

The standalone Worker runtime imports only the selected project's server module and its pinned capability server closure. Its `projectCatalog` is intentionally broader: Preview uses every project registered in `projects/index.json`, while Production uses every project selected in `releases/portfolio.json`. Root stages only the corresponding project manifests under `_output/source/catalogue-projects/`; these metadata files do not cause other project server modules or capability modules to be compiled or loaded. The registry generator receives separate module and catalogue project IDs/directories so cross-project route redirects remain available from each standalone Worker.
