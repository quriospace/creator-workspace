# Consumer setup

Create an independent repository with GitHub Use this template, set `kit/manifest.json` to the canonical template, protect main and configure the unique Cloudflare Worker name in `wrangler.jsonc`. Create GitHub Actions `Development` and `Production` environments, restrict both to deployments from `main`, and add environment-scoped `CLOUDFLARE_ACCOUNT_ID` variables and `CLOUDFLARE_API_TOKEN` secrets with separate least-privilege credentials. Keep Production protected by required reviewers. Disable Cloudflare automatic builds; GitHub Actions is the only deployment controller.

Projects are independently buildable applications. Run `npm install`, `npm run typecheck` and `npm run build` from the project directory. The build emits a portable `dist/` artifact; the workspace assembler consumes that artifact and does not compile project source. To extract a project later, move the project directory and its Git history to a separate repository without changing its build command or source imports.

If a project opts into a client capability, its package dependency uses the capability's published package name/version. Publish the capability package before extracting a project that depends on it. The workspace builder resolves the in-repository package locally while building this template repository.

If a project needs persistence, configure separate Development and Production Supabase projects and public Vite variables as described in `BACKEND_STANDARD.md`. Add `supabase-data` to the project manifest, declare its package dependency and create a project-owned client adapter. Never put service-role keys or passwords in browser variables.

For this repository's workflow, an authorized owner, member or collaborator first comments exactly `/validate-workspace` on an open PR, then requests its isolated Preview with `/deploy-preview` after PR validation succeeds. Preview uses synthetic data and Development values. Production is deployed only through the manual **Deploy production** Actions workflow from `main`, after explicit confirmation and successful Main validation. Post-merge automation handles Preview cleanup and validated release tagging. See [GitHub workflow operations](GITHUB_WORKFLOW.md) for the complete procedure. Ask a trusted adult to review cloud permissions, secrets and production settings.


Use the same unprefixed names in both environments. Public values such as `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `TURNSTILE_SITE_KEY` are environment variables; `SUPABASE_SERVICE_ROLE_KEY`, `TURNSTILE_SECRET_KEY`, `TURNSTILE_SESSION_SECRET`, `IDENTITY_COOKIE_SECRET` and `DATA_DATABASE_URL` are environment secrets. Preview-only OAuth configuration (`OAUTH_KV_NAMESPACE_ID`, `MCP_OAUTH_PASSPHRASE`) belongs only in Development.
