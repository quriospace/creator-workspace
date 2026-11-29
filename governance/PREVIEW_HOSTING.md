# Cloudflare Workers hosting and previews

## Hosting standard

Use one Cloudflare Worker with Static Assets for the workspace portfolio and project releases. GitHub is the source of truth; Cloudflare Workers Builds handles production deployments and explicitly requested branch previews. Do not configure a parallel GitHub Pages or Cloudflare Pages deployment.

The Worker uses `wrangler.jsonc` and serves the generated `_site/` directory. Production assets are built from immutable project release tags. Branch previews are built from the current branch's project files.

## Existing Git connection

The repository is connected to Cloudflare Workers Builds:
- Production branch: `main`
- Worker: `creator-workspace-kit`
- Preview builds are configured separately from production.

Set the build commands in Cloudflare Workers Builds (root directory `/`):

**Production**
- Build command: `npm install --no-package-lock --no-audit --no-fund && npm run build:worker`
- Deploy command: `npx wrangler deploy`

**Preview**
- Build command: `npm install --no-package-lock --no-audit --no-fund && npm run build:preview`
- Deploy command: `npx wrangler preview`

## On-demand preview policy

Do not build a Cloudflare preview for every intermediate commit. Configure the preview branch entry to disable automatic builds (`auto_build: false`) while retaining the preview itself. Then use the repository workflow `.github/workflows/deploy-preview.yml` to request a preview at a deliberate checkpoint.

The workflow is manually dispatched from GitHub Actions:
1. Select **Deploy Cloudflare branch preview**.
2. Select the branch to preview (not `main`).
3. Choose `yes` to confirm the preview request.
4. Check the resulting Cloudflare build status and open the generated preview URL before testing.

The workflow requires these GitHub repository settings:
- Secret `CLOUDFLARE_API_TOKEN`: a user-scoped Cloudflare API token with Workers CI Write permission.
- Variable `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.
- Variable `CLOUDFLARE_WORKER_TAG`: the Worker's system-generated script tag, not its display name.
- Variable `CLOUDFLARE_PREVIEW_ID`: the ID of the existing non-production preview entry (not a trigger UUID).

The Cloudflare Builds API requires a user-scoped token; an account-owned token is not accepted for these endpoints. Keep the token in GitHub Actions secrets. Never paste it into chat, commit it, or expose it in workflow output. A trusted adult should create and configure the token and GitHub secret. Do not put production credentials in the preview workflow.

This workflow only queues the build. A successful queue response is not proof of a successful build or a usable preview. Verify Cloudflare's final build status and open the preview URL.

## Environment variables

React/Vite projects read browser configuration at build time:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_APP_ID` (project-specific)

Set the URL and publishable key separately in the Production and Preview build environments. Use the development Supabase project and synthetic test users for previews. Use a separate production project before handling real user data. `VITE_*` values are bundled into browser JavaScript; never put secret/service-role keys in them.

## Build behavior

- `npm run build:worker` creates `_site/` from the portfolio and exact immutable project tags.
- `npm run build:preview` creates `_site/` from the current branch, including project source changes not yet released.
- React projects are compiled with Vite; legacy HTML/CSS/JavaScript projects remain supported.
- Projects are served under `/projects/<project-id>/`.
- Server-side API routes are not part of this static starter yet. Use Supabase directly for client-safe data access; add a dedicated Worker entrypoint and tests before introducing custom server endpoints.

## Preview safety

- Preview URLs are public unless access protection is configured.
- Use synthetic data only.
- Do not put personal information, credentials or private files in the repository or preview.
- Do not claim a preview is available until Cloudflare reports a successful build and its URL has been opened.
- GitHub Actions preview artifacts are diagnostic only; they are not deployed Worker previews.
