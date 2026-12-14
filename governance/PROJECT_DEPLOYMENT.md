# Project deployment

## Ownership and boundary

Each project owns its application source, `project.json`, package manifest, build command, and two static Cloudflare Worker configurations:

- `projects/<id>/wrangler.jsonc` — Production Worker identity and bindings.
- `projects/<id>/wrangler.preview.jsonc` — Preview Worker identity and Preview-only bindings.

The same files are included in both starters. The root workspace prepares the selected project and pinned capability closure, compiles the application, and generates the one-project runtime registry. The platform package receives those outputs and explicit paths to assemble the standalone Worker artifact, validate it, and invoke Wrangler. It does not discover the workspace root, infer project identity from the current directory, or execute root scripts.

There is no Wrangler config generator. The platform builder copies the checked-in project configs unchanged. The trusted validator enforces Worker identity, entrypoint, assets routing, and environment-specific binding policy before Wrangler receives the artifact.

The private, unpublished `@creator-workspace/platform` package owns Worker assembly, artifact validation, and deployment mechanics. Project build/deploy commands delegate to root-owned orchestration and public package APIs. Deployment currently requires this workspace checkout.

## One project per run

Every project deployment requires exactly one project ID. Preview selects a registered project from the PR source. Production selects a project already included in the immutable release portfolio. Only that project's pinned capability dependency closure is built. Root source preparation, application build, runtime-registry generation, and platform assembly each reject mismatched project identity or invalid inputs.

## Commands and API

From a project directory:

- `npm run build:preview`
- `npm run deploy:preview`
- `npm run build:production`
- `npm run deploy:production`

Project build scripts call root orchestration. Project deploy scripts call the public mode-specific platform API with explicit config. Credentialed workflows use the package-provided CLI binaries from the trusted workspace checkout and never execute project scripts from PR-controlled artifacts.

The public CLI commands are:

- `platform:build:worker:preview --config <file>`
- `platform:build:worker:production --config <file>`
- `platform:validate:worker:artifact --config <file>`
- `platform:deploy:worker:preview --config <file>`
- `platform:deploy:worker:production --config <file>`
- `platform:delete:worker:preview --config <file>`

CLI config paths are resolved relative to the config file. Programmatic APIs receive explicit config objects. Do not introduce a public generic environment switch. Shared package implementation remains private under `src/internal`.

The public APIs are separate:

- `@creator-workspace/platform/deployment/preview`
- `@creator-workspace/platform/deployment/production`

## Preview

Preview uses current PR project source and Development-only Turnstile values. Required environment: `PR_NUMBER`, `PREVIEW_HEAD_SHA`, `CLOUDFLARE_API_TOKEN`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, and `TURNSTILE_SESSION_SECRET`. The Preview deployment is PR-scoped and must be removed when its PR closes. Wrangler `name` is exactly the project ID; the PR preview name is `pr-<number>` and cleanup targets that project ID.

PR-controlled source and Wrangler JSONC are built without Cloudflare credentials. The trusted deploy job validates the uploaded config against a strict allowlist before using Development credentials. It does not execute PR-controlled scripts in the credentialed job.

## Production

Production uses the project's immutable release tag and requires the project to be selected in `releases/portfolio.json`. Run only through a protected GitHub Production environment from `main`, with explicit confirmation and Production-only credentials. The package validates the main-branch and confirmation context; GitHub environment protection remains the actual approval boundary.
