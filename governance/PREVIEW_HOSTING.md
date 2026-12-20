# Cloudflare Workers hosting and previews

> Legacy hosting path: this document covers the shared workspace Worker and root-level project Preview system. Package-app Preview/Production deployments are documented in `docs/CREATOR_WORKSPACE_ARCHITECTURE.md`, `docs/PLATFORM_OPERATIONS.md` and `governance/GITHUB_WORKFLOW.md`.

One Cloudflare Worker with Static Assets serves the workspace. Wrangler's main entry is the compiled `_site/_worker.js`; `src/worker.ts` is the standard application entrypoint. Worker-first routing is enabled for every path with Wrangler `assets.run_worker_first: ["/*"]`. The shared Worker therefore runs before static-asset matching for project pages, APIs, platform routes and other paths; the security gate cannot be bypassed by requesting a static asset directly. Platform APIs use `/api/platform/*`, capabilities `/api/capabilities/<id>/*`, and project APIs `/api/projects/<id>/*`. There is no Worker/deployment per project.

## Project artifact boundary

Every project owns its build command and dependencies. Preview and Production first prepare their different selected sources into generated `_src/`, then use the same project build and site-assembly pipeline. Project artifacts are built into `_build/`; public UI and the Worker are assembled into `_site/`. The assembler consumes compiled artifacts only, keeps server modules private and never imports or compiles project source.

## Home and routing

Home is an ordinary project with normal registration, Preview, immutable release tagging and portfolio selection. Its manifest claims `/`, and the generic asset router serves that route when Home is selected. If Home is excluded from the Production portfolio, `/` may return 404. Home owns its UI and API; its API currently returns hard-coded sample content in both build types plus the selected project catalogue.

## Preview and Production

Preview deployment is requested with an authorized `/deploy-preview` PR comment after `/validate-workspace` has succeeded for the exact current PR HEAD. The workflow independently checks that validation, builds the prospective merge commit and all registered projects, validates the PR artifact, then runs Wrangler from the trusted deployment job using default-branch configuration. PR-controlled scripts/dependencies never run with the Cloudflare token. Requests for the same PR are serialized; an active deployment is not cancelled, and stale PR revisions are rejected by freshness checks. Production deployment is a separate manual `Deploy production` workflow dispatch from `main`, gated by confirmation, exact-commit Main validation and the Production environment. See [GitHub workflow operations](GITHUB_WORKFLOW.md) for authoritative triggers and procedures. Preview uses Development Supabase account settings; Production uses the separate Production Supabase account settings.

The shared project contract exposes `buildType` (`preview` or `production`) to every project server API and `VITE_BUILD_TYPE` to client builds. This is not a data privacy mechanism. Supabase account separation remains the data boundary; privacy and data-source integration are separate follow-up work.

## Preview browser MCP

Every deployed Preview uses `src/preview-worker.ts`, which exposes the official Cloudflare Playwright MCP endpoint at `/mcp` while forwarding every other request to `src/worker.ts`. The static `wrangler.preview.jsonc` declares its Preview-only Browser Run binding, `WorkspaceMCP` Durable Object, variables, migration, compatibility flag and worker-first route. The ordinary `wrangler.jsonc` may remain unchanged while the shared Worker implementation it bundles changes. Production uses `src/worker.ts`; Preview substitutes `src/preview-worker.ts` to add Preview-only MCP/OAuth and Browser Run infrastructure. Both Wrangler asset configurations use the catch-all `run_worker_first: ["/*"]` route. ChatGPT is the primary MCP client; this is a Preview-only developer endpoint, not a project capability or Production service. Browser Run module-initialization and quota behaviour remains subject to a separately authorized runtime experiment.


The OAuth authorization request always includes the required `mcp:access` scope, even when an MCP client omits it from its initial request. The consent page displays this permission as mandatory and submits it as a hidden field explicitly associated with the authorization form; optional scopes remain user-selectable and are associated with that same form. The issued token therefore carries the scope enforced by the MCP request handler. The authorization page explicitly captures the Turnstile callback into a hidden form field, disables approval until a token exists, clears expired/error tokens, and starts a fresh consent transaction when Siteverify reports a missing or already-used token.


## Turnstile configuration by environment

The shared project-access gate is part of the standard Worker runtime in Development, Preview and Production. It requires all three Worker bindings: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` and `TURNSTILE_SESSION_SECRET` (at least 32 characters). Protected pages and APIs fail closed with HTTP 503 and an actionable configuration message when any value is missing or invalid; they are never silently treated as public.

- **Development:** configure the three values in the local Worker `.dev.vars` file. Use a Development Turnstile site/secret pair and a unique local signing secret.
- **Preview:** the trusted Preview deployment installs the Development site key, Siteverify secret and signing secret as Worker runtime values. The same Turnstile pair is used for the project-access gate and the separate Preview MCP OAuth challenge, but each flow validates its own action and entry point.
- **Production:** configure the GitHub Production environment variable `PRODUCTION_VITE_TURNSTILE_SITE_KEY` and environment secrets `PRODUCTION_TURNSTILE_SECRET_KEY` and `PRODUCTION_TURNSTILE_SESSION_SECRET`. The Production workflow validates all three before rollout and installs them as Worker secrets. Missing values or a signing secret shorter than 32 characters stop deployment.

The public `VITE_TURNSTILE_SITE_KEY` is used by project client builds; the Worker also receives the site key as `TURNSTILE_SITE_KEY`. The Siteverify secret and session-signing secret are never exposed as Vite variables. Preview MCP OAuth has its own authorization policy and shared passphrase; it does not reuse the project-access session cookie or token.
