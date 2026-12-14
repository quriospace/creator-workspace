# Cloudflare Workers hosting and project Previews

Each independently deployed project has its own Cloudflare Worker and Static Assets artifact. The project Worker contains only that project's API, pinned capability server dependency closure and bundled platform runtime. Each project checks in its own `wrangler.jsonc` and `wrangler.preview.jsonc`. These static files define the project Worker identity, assets routing and environment-specific bindings. The root workspace prepares the project and runtime registry; the platform package assembles the Worker from explicit inputs and copies the configs unchanged. No config generator is involved. A trusted validator enforces a strict allowlist and verifies that the Worker name matches the selected project before deployment.

The workspace integration build remains available for CI and local validation, but each invocation selects exactly one project. It is not deployed as a workspace-wide Preview or Production Worker. There is no bulk project Worker build or deployment workflow. The standalone project Worker entrypoint is `src/project-worker.ts`; the workspace site Worker entrypoint is `src/project-site-worker.ts`. These are Worker entrypoints, not deployment scripts.

## Project artifact boundary

Every project owns its application build command and dependencies. Root orchestration prepares current PR source for exactly one selected project in Preview, or exactly one immutable release selected from `releases/portfolio.json` in Production. It builds only that project's pinned capability dependency closure and generates a one-project runtime registry. The platform package then bundles the standalone Worker from explicit source/artifact paths, copies the two project-owned Wrangler configs, and emits one portable Worker artifact. The assembler keeps server modules private and public assets separate.

## Preview and Production

Preview is requested with an authorized `/preview <project-id>` PR comment. It builds the prospective merge commit without Cloudflare credentials, then validates the artifact in a trusted deployment job before using Development credentials. Closing the PR triggers cleanup for Previews requested on that PR.

Production is dispatched manually from `main`, with a selected portfolio project and explicit confirmation. The workflow requires successful validation for the exact main SHA and the protected Production environment. Preview and Production are separate package APIs, CLIs and explicit configuration contracts. All CLI operations require `--config <file>`; workflows call public package binaries and do not reference package-internal source or script paths.

The project Worker exposes the standard project health endpoint at `/api/projects/<id>/health`. The selected-project Preview workflow checks this endpoint after deployment. It does not deploy the legacy workspace Preview MCP/OAuth endpoint; use local Playwright for browser automation.

## Turnstile configuration by environment

The shared project-access gate requires `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` and `TURNSTILE_SESSION_SECRET` (at least 32 characters). Protected pages and APIs fail closed with HTTP 503 and an actionable configuration message when any value is missing or invalid.

- **Development:** configure the three values in the local Worker `.dev.vars` file. Use a Development Turnstile site/secret pair and a unique local signing secret.
- **Preview:** the trusted project Preview deployment installs the Development site key, Siteverify secret and signing secret as Worker runtime values.
- **Production:** configure GitHub Production environment variable `PRODUCTION_VITE_TURNSTILE_SITE_KEY` and secrets `PRODUCTION_TURNSTILE_SECRET_KEY` and `PRODUCTION_TURNSTILE_SESSION_SECRET`. The Production workflow validates all three before deployment.

The public `VITE_TURNSTILE_SITE_KEY` is used by project client builds; the Worker also receives the site key as `TURNSTILE_SITE_KEY`. Siteverify and session-signing secrets are never exposed as Vite variables.
