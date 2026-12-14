# Project deployment

## Ownership and boundary

Each project owns its application source, `project.json`, package manifest, build command, and two static Cloudflare Worker configurations:

- `projects/<id>/wrangler.jsonc` — Production Worker identity and bindings.
- `projects/<id>/wrangler.preview.jsonc` — Preview Worker identity and Preview-only bindings.

The same files are included in both starters. The project Worker build copies these checked-in files into the portable deployment artifact. There is no Wrangler config generator. The trusted deployment validator enforces the allowed Worker identity, entrypoint, assets routing, and environment-specific binding policy before Wrangler receives the artifact.

The private, unpublished `@creator-workspace/platform` package owns shared build/deploy mechanics. Project deployment commands use its package-provided CLI binaries. Application builds remain independently runnable; deployment currently requires this workspace checkout.

## One project per run

Every project deployment requires exactly one project ID. Preview selects a registered project from the PR source. Production selects a project already included in the immutable release portfolio. Only that project's pinned capability dependency closure is built. The project source-preparation, application-build, Worker-build, and deployment entrypoints reject multi-project selections.

## Commands and API

From a project directory:

- `npm run build:worker:preview`
- `npm run deploy:preview`
- `npm run build:worker:production`
- `npm run deploy:production`

The platform CLI commands prepend `platform:` to the corresponding project script intent. Credentialed deployment workflows invoke the platform deploy binaries directly from the trusted workspace checkout; they do not execute project scripts from the PR artifact or require the project directory to exist in the trusted checkout. The platform commands are:

- `platform:build:worker:preview`
- `platform:deploy:preview`
- `platform:build:worker:production`
- `platform:deploy:production`
- `platform:delete:preview`

The public APIs are separate:

- `@creator-workspace/platform/deployment/preview`
- `@creator-workspace/platform/deployment/production`

Do not introduce a public generic environment switch. Shared code belongs in private package internals. The mode-specific modules export `buildWorkerPreview`/`deployPreview`/`deletePreview` and `buildWorkerProduction`/`deployProduction`; the generic mode parameter is private to `src/internal`.

## Preview

Preview uses current PR project source and Development-only Turnstile values. Required environment: `PR_NUMBER`, `PREVIEW_HEAD_SHA`, `CLOUDFLARE_API_TOKEN`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, and `TURNSTILE_SESSION_SECRET`. The Preview deployment is PR-scoped and must be removed when its PR closes. Wrangler `name` is exactly the project ID; the PR preview name is `pr-<number>` and cleanup targets that project ID.

PR-controlled source and Wrangler JSONC are built without Cloudflare credentials. The trusted deploy job validates the uploaded config against a strict allowlist before using Development credentials. It does not execute PR-controlled scripts in the credentialed job.

## Production

Production uses the project's immutable release tag and requires the project to be selected in `releases/portfolio.json`. Run only through a protected GitHub Production environment from `main`, with explicit confirmation and Production-only credentials. The package validates the main-branch and confirmation context; GitHub environment protection remains the actual approval boundary.
