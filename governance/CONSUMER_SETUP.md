# Consumer setup

Create an independent repository with GitHub Use this template, set `kit/manifest.json` to the canonical template, protect main and configure the unique Cloudflare Worker name in `wrangler.jsonc`. Add repository variable `CLOUDFLARE_ACCOUNT_ID` and secret `CLOUDFLARE_API_TOKEN`; disable Cloudflare automatic builds. GitHub Actions provides trusted CI deployment control; the platform CLI also supports local Development operations and explicitly selected deployment/migration operations.

Projects are independently buildable applications. Run `npm install`, `npm run typecheck` and `npm run build` from the project directory. The build emits a portable `dist/` artifact; the workspace assembler consumes that artifact and does not compile project source. To extract a project later, move the project directory and its Git history to a separate repository without changing its build command or source imports.

If a project opts into a client capability, its package dependency uses the capability's published package name/version. Publish the capability package before extracting a project that depends on it. The workspace builder resolves the in-repository package locally while building this template repository.

If a project needs persistence, configure separate Development and Production Supabase projects and public Vite variables as described in `BACKEND_STANDARD.md`. Add `supabase-data` to the project manifest, declare its package dependency and create a project-owned client adapter. Never put service-role keys or passwords in browser variables.

For this repository's workflow, an authorized owner, member or collaborator first comments exactly `/validate-workspace` on an open PR, then requests its isolated Preview with `/deploy-preview` after PR validation succeeds. Preview uses synthetic data and Development values. Production is deployed only through the manual **Deploy production** Actions workflow from `main`, after explicit confirmation and successful Main validation. Post-merge automation handles Preview cleanup and validated release tagging. See [GitHub workflow operations](GITHUB_WORKFLOW.md) for the complete procedure. Ask a trusted adult to review cloud permissions, secrets and production settings.


## Package-based application CLI

The package platform discovers contract-v2 applications from the repository root and direct child directories under `packages/apps/` and `apps/`. A root-level application is discovered directly. To use other roots, add `creator-workspace.config.json` with `applications.roots`, for example `["apps", "services"]`. The CLI never scans `node_modules` or treats installed capability/provider dependencies as managed applications.

From the repository root, use `cw apps list`, `cw build --app <id>`, `cw test --all`, or `cw build --all`. Deploy and migration operations require one selected application and an explicit Preview or Production profile. The CLI loads `.env` by default or a selected file with `--env-file .env.preview`; shell variables take precedence. Use `cw workflow deploy --app <id> --profile preview` for the complete local test/build/deploy/live-test sequence, or standalone `cw build`, `cw test`, `cw deploy` and `cw migrate` commands for individual operations. Keep `.env` files out of Git and commit only `.env.example`. See [Platform operations](../docs/PLATFORM_OPERATIONS.md) for environment loading and command details.

The platform packages in this repository currently use private packages and local `file:` dependencies. This supports the kit monorepo and repositories created from its template. Installing these packages from an unrelated repository as published dependencies requires a separate package-publication/versioning release; the current implementation does not claim that distribution path is ready.


The application registry owns repository-local application discovery. Workflow orchestration owns named end-to-end operation sequences only; it is not required for standalone operations. GitHub Actions invokes the same workflow stages while retaining revision authorization, protected environments, credentials and artifact transfer. Neither package performs Git/GitHub operations.
