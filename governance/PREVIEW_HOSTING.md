# Cloudflare Workers hosting and previews

## Hosting standard

Use one Cloudflare Worker with Static Assets for the workspace portfolio and project releases. GitHub is the source of truth; Cloudflare Workers Builds handles automatic production deployments and isolated branch previews. Do not configure a parallel GitHub Pages or Cloudflare Pages deployment.

The Worker uses `wrangler.jsonc` and serves the generated `_site/` directory. Production assets are built from immutable project release tags. Branch previews are built from the current branch's project files.

## Existing Git connection

The repository is connected to Cloudflare Workers Builds:
- Production branch: `main`
- Worker: `creator-workspace-kit`
- Branch previews: enabled
- Preview deploy command: `npx wrangler preview`
- Production deploy command: `npx wrangler deploy`

Set the build commands in Cloudflare Workers Builds (root directory `/`):

**Production**
- Build command: `npm install --no-package-lock --no-audit --no-fund && npm run build:worker`
- Deploy command: `npx wrangler deploy`

**Preview**
- Build command: `npm install --no-package-lock --no-audit --no-fund && npm run build:preview`
- Deploy command: `npx wrangler preview`

Keep previews enabled. Cloudflare posts preview URLs and build status to pull requests. Subsequent pushes update the branch preview; the immutable deployment URL identifies one exact build.

A trusted adult should review the hosting configuration before changing production deployment settings. Do not share Cloudflare credentials or tokens with an AI session.

## Build behavior

- `npm run build:worker` creates `_site/` from the portfolio and exact immutable project tags.
- `npm run build:preview` creates `_site/` from the current branch, including project source changes not yet released.
- React projects are compiled with Vite; legacy HTML/CSS/JavaScript projects remain supported.
- Projects are served under `/projects/<project-id>/`.
- Server-side API routes are not part of this static starter yet. Use Supabase directly for client-safe data access; add a dedicated Worker entrypoint and tests before introducing custom server endpoints.

## Environment variables

React/Vite projects read browser configuration at build time:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_APP_ID` (project-specific)

Set the URL and publishable key separately in the Production and Preview build environments. Use the development Supabase project and synthetic test users for previews. Use a separate production project before handling real user data. `VITE_*` values are bundled into browser JavaScript; never put secret/service-role keys in them.

## Preview rules

- Preview URLs are public unless access protection is configured.
- Use synthetic data only.
- Do not put personal information, credentials or private files in the repository or preview.
- Do not claim a preview is available until Cloudflare reports a successful build and its URL has been opened.
- GitHub Actions artifacts are diagnostic only, not the creator-facing preview.
