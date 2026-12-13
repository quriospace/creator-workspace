# Cloudflare Workers hosting and previews

One Cloudflare Worker with Static Assets serves the workspace. Wrangler's main entry is the compiled `_site/_worker.js`; `src/worker.ts` is the standard application entrypoint. Worker-first routing is enabled for `/` and `/api/*`, so the application API dispatcher and root asset handling run before static-asset matching. Platform APIs use `/api/platform/*`, capabilities `/api/capabilities/<id>/*`, and project APIs `/api/projects/<id>/*`. There is no Worker/deployment per project.

## Project artifact boundary

Every project owns its build command and dependencies. Preview and Production first prepare their different selected sources into generated `_src/`, then use the same project build and site-assembly pipeline. Project artifacts are built into `_build/`; public UI and the Worker are assembled into `_site/`. The assembler consumes compiled artifacts only, keeps server modules private and never imports or compiles project source.

## Home and routing

Home is an ordinary project with normal registration, Preview, immutable release tagging and portfolio selection. Its manifest claims `/`, and the generic asset router serves that route when Home is selected. If Home is excluded from the Production portfolio, `/` may return 404. Home owns its UI and API; its API currently returns hard-coded sample content in both build types plus the selected project catalogue.

## Preview and Production

Preview is requested only by an authorized `/preview` PR comment. It builds the prospective merge commit and all registered projects. The PR artifact is validated before the trusted deployment job runs Wrangler using default-branch configuration. PR-controlled scripts/dependencies never run with the Cloudflare token. Preview uses Development Supabase account settings; Production uses the separate Production Supabase account settings.

The shared project contract exposes `buildType` (`preview` or `production`) to every project server API and `VITE_BUILD_TYPE` to client builds. This is not a data privacy mechanism. Supabase account separation remains the data boundary; privacy and data-source integration are separate follow-up work.

## Preview browser MCP

Every deployed Preview uses `src/preview-worker.ts`, which exposes the official Cloudflare Playwright MCP endpoint at `/mcp` while forwarding every other request to `src/worker.ts`. The static `wrangler.preview.jsonc` declares its Preview-only Browser Run binding, `WorkspaceMCP` Durable Object, variables, migration, compatibility flag and worker-first route. The ordinary `wrangler.jsonc` and Production Worker remain unchanged. ChatGPT is the primary MCP client; this is a Preview-only developer endpoint, not a project capability or Production service. Browser Run module-initialization and quota behaviour remains subject to a separately authorized runtime experiment.


The OAuth authorization request always includes the required `mcp:access` scope, even when an MCP client omits it from its initial request. The consent page displays this permission as mandatory and submits it as a hidden field explicitly associated with the authorization form; optional scopes remain user-selectable and are associated with that same form. The issued token therefore carries the scope enforced by the MCP request handler. The authorization page explicitly captures the Turnstile callback into a hidden form field, disables approval until a token exists, clears expired/error tokens, and starts a fresh consent transaction when Siteverify reports a missing or already-used token.
