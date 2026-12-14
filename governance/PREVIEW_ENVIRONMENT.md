# Project Preview environment

A project Preview is requested by commenting `/preview <project-id>` on an open PR. The workflow resolves the exact prospective merge commit, builds only the requested registered project and its pinned capability dependency closure without Cloudflare credentials, validates the artifact with trusted tooling, then deploys that one project. A request for another project is a separate workflow run. Pushes, PR synchronization and validation completion never deploy automatically.

## Configuration and isolation

- Each selected project has its own Worker identity and PR-scoped Preview.
- PR-controlled source and its static Preview JSONC config are built without Cloudflare credentials. The deploy job runs trusted validation code that rejects unapproved config fields and bindings before exposing Preview credentials.
- Preview uses Development Supabase public build values and Development Turnstile settings only. Never reuse Production credentials or resources.
- Closing a PR triggers cleanup for project Previews requested on that PR.
- There is no workspace-wide project Worker deployment workflow. The workspace integration build is used for CI/local validation, not deployed as a bulk Preview.

## Required Preview configuration

The build consumes `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. The trusted deployment job installs `DEVELOPMENT_TURNSTILE_SECRET_KEY` and `DEVELOPMENT_TURNSTILE_SESSION_SECRET` as Worker secrets. Only projects that declare an AI capability receive the Preview AI binding in their project-owned Preview config; Production keeps AI disabled.

The shared project-access gate requires the site key, Siteverify secret and session-signing secret. The signing secret must contain at least 32 characters. Private Siteverify/signing secrets are never build variables.

## Developer flow

1. Open or update a PR and wait for a clean prospective merge commit.
2. Comment `/preview <project-id>` for the one project under review.
3. Wait for artifact validation, deployment and the selected project's health check.
4. Verify the returned project Preview URL using synthetic, disposable data.
5. Close the PR to trigger cleanup.

The legacy workspace Preview MCP/OAuth endpoint is not deployed by project Preview. Use local Playwright for browser verification; do not assume a hosted `/mcp` endpoint exists.

## Production

Production is never deployed automatically by a push, PR merge, validation completion or Preview request. Dispatch **Deploy one project to Production** from `main`, select one project in `releases/portfolio.json`, and explicitly confirm. The workflow requires successful validation for the exact main SHA, deploys only that project's immutable release, uses the protected Production environment, and rechecks main freshness before deployment.

After all required validation jobs succeed on a main-branch push, the Validate workspace workflow creates eligible immutable project/capability release tags in a separate permission-scoped job. Tag creation is not a deployment.
