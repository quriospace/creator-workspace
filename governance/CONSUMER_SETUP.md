# Legacy template consumer setup

> Legacy template setup: these instructions apply to repositories generated from the root workspace project template. They are not the package-app deployment procedure; see `docs/CREATOR_WORKSPACE_ARCHITECTURE.md` and `docs/PLATFORM_OPERATIONS.md` for package applications.

Create an independent repository with GitHub Use this template, set `kit/manifest.json` to the canonical template, protect main and configure the unique Cloudflare Worker name in `wrangler.jsonc`. Add repository variable `CLOUDFLARE_ACCOUNT_ID` and secret `CLOUDFLARE_API_TOKEN`; disable Cloudflare automatic builds. GitHub Actions is the only deployment controller.

Projects are independently buildable applications. Run `npm install`, `npm run typecheck` and `npm run build` from the project directory. The build emits a portable `dist/` artifact; the workspace assembler consumes that artifact and does not compile project source. To extract a project later, move the project directory and its Git history to a separate repository without changing its build command or source imports.

If a project opts into a client capability, its package dependency uses the capability's published package name/version. Publish the capability package before extracting a project that depends on it. The workspace builder resolves the in-repository package locally while building this template repository.

If a project needs persistence, configure separate Development and Production Supabase projects and public Vite variables as described in `BACKEND_STANDARD.md`. Add `supabase-data` to the project manifest, declare its package dependency and create a project-owned client adapter. Never put service-role keys or passwords in browser variables.

For this repository's workflow, an authorized owner, member or collaborator first comments exactly `/validate-workspace` on an open PR, then requests its isolated Preview with `/deploy-preview` after PR validation succeeds. Preview uses synthetic data and Development values. Production is deployed only through the manual **Deploy production** Actions workflow from `main`, after explicit confirmation and successful Main validation. Post-merge automation handles Preview cleanup and validated release tagging. See [GitHub workflow operations](GITHUB_WORKFLOW.md) for the complete procedure. Ask a trusted adult to review cloud permissions, secrets and production settings.
