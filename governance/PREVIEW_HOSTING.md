# Cloudflare Workers hosting and previews

One Cloudflare Worker with Static Assets serves the workspace. Wrangler's main entry is the compiled `_site/_worker.js`; `src/worker.ts` is the provider adapter. Worker-first routing is enabled for `/`, `/home` and `/api/*`, so the root redirect and API dispatcher run before static-asset matching. Platform APIs use `/api/platform/*`, capabilities `/api/capabilities/<id>/*`, and project APIs `/api/projects/<id>/*`. No Worker/deployment per project.

## Project artifact boundary

Every project owns its build command and dependencies. Preview and Production first prepare their different selected sources into generated `_src/`, then use the same project build and site-assembly pipeline. Project artifacts are built into `_build/`; public UI and the Worker are assembled into `_site/`. The assembler consumes compiled artifacts only, keeps server modules private and never imports or compiles project source.

## Home and routing

Home is an ordinary project with normal registration, Preview, immutable release tagging and portfolio selection. Its route prefix is `/home`; the runtime's only Home-specific convenience is redirecting `/` to `/home`. If Home is excluded from the Production portfolio, the redirect may lead to a 404. Home owns its UI and API; its API currently returns hard-coded sample content in both build types plus the selected project catalogue.

## Preview and Production

Preview is requested only by an authorized `/preview` PR comment. It builds the prospective merge commit and all registered projects. The PR artifact is validated before the trusted deployment job runs Wrangler using default-branch configuration. PR-controlled scripts/dependencies never run with the Cloudflare token. Preview uses Development Supabase account settings; Production uses the separate Production Supabase account settings.

The shared project contract exposes `buildType` (`preview` or `production`) to every project server API and `VITE_BUILD_TYPE` to client builds. This is not a data privacy mechanism. Supabase account separation remains the data boundary; privacy and data-source integration are separate follow-up work.

Remote Playwright MCP is a separate developer-tool Worker.
