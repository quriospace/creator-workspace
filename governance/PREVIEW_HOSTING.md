# Cloudflare Workers hosting and previews

One Cloudflare Worker with Static Assets serves the workspace. Wrangler's main entry is the compiled `_site/_worker.js`; `src/worker.ts` is the provider adapter source. The Worker receives the `ASSETS` binding, and `run_worker_first` routes `/api/*` through the runtime. Platform APIs use `/api/platform/*`, capabilities `/api/capabilities/<id>/*`, and project APIs `/api/projects/<id>/*`. No Worker/deployment per project.

## Project artifact boundary

Every project owns its build command and dependencies. Preview copies each registered project to an isolated temporary directory and runs that project's build. Production does the same from the immutable project release tag. Each build emits a portable `dist/` artifact containing static UI, `project.json` and optional self-contained `server.js`. The assembler copies public files into the site, keeps server modules private, generates the runtime registry from those compiled artifacts and bundles one Worker. It never imports or compiles project source. A project can therefore move to another repository without changing its source or build command.

## Preview and Production

Preview is requested only by an authorized `/preview` PR comment. It builds the prospective merge commit, all registered project artifacts and the composed Worker bundle. The PR artifact is validated before the trusted deployment job runs Wrangler using default-branch configuration. PR-controlled scripts/dependencies never run with the Cloudflare token. Preview uses Development public browser values and synthetic creator profile/data only; no production bindings/secrets. Preview URLs are public unless separately protected.

Production builds only portfolio-selected immutable project releases and composes them with platform/capability runtime code from reviewed main. Preview and Production use the same project artifact contract and compiled Worker entry. Remote Playwright MCP is a separate developer-tool Worker.
