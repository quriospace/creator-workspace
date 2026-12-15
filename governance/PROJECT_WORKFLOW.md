# Project workflow

Projects live in `projects/<id>/` and own their application source, `project.json`, package manifest, build, tests, optional server module, and static Preview/Production Wrangler configs.

## Deployment ownership

Root orchestration owns project selection, source preparation, pinned capability resolution/compilation, application build orchestration, and generation of the one-project runtime registry. It then calls the public `@creator-workspace/platform/deployment/preview` or `/production` API with explicit project identity and absolute paths.

The platform package owns Worker artifact preflight and assembly, trusted artifact validation, deployment config/path validation, Wrangler environment and command handling, deployment, and Preview cleanup. Platform does not discover the workspace, infer project identity from a working directory, import root/project files, or execute root scripts. Workflows use the public CLI binaries only.

CLI config file path values are resolved relative to the config file. Programmatic API path values must be absolute. The standalone Worker entrypoint imports the generated runtime registry from a fixed source-relative path; root generates it before invoking platform. Project Wrangler configs remain static and are copied unchanged.

## CLI namespace

- `platform:build:worker:preview`
- `platform:build:worker:production`
- `platform:validate:worker:artifact`
- `platform:deploy:worker:preview`
- `platform:deploy:worker:production`
- `platform:delete:worker:preview`

The package is private and unpublished. Extracted projects cannot independently deploy until package distribution is approved.
