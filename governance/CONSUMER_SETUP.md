# Consumer setup

Create an independent repository with GitHub Use this template, set `kit/manifest.json` to the canonical template, protect main and configure the unique Cloudflare Worker name in `wrangler.jsonc`. Add repository variable `CLOUDFLARE_ACCOUNT_ID` and secret `CLOUDFLARE_API_TOKEN`; disable Cloudflare automatic builds. GitHub Actions is the only deployment controller.

Projects are independently buildable applications. Run `npm install`, `npm run typecheck` and `npm run build` from the project directory. The build emits a portable `dist/` artifact; the workspace assembler consumes that artifact and does not compile project source. To extract a project later, move the project directory and its Git history to a separate repository without changing its build command or source imports.

If a project opts into a client capability, its package dependency uses the capability's published package name/version. Publish the capability package before extracting a project that depends on it. The workspace builder resolves the in-repository package locally while building this template repository.

If a project needs persistence, configure separate Development and Production Supabase projects and public Vite variables as described in `BACKEND_STANDARD.md`. Add `supabase-data` to the project manifest, declare its package dependency and create a project-owned client adapter. Never put service-role keys or passwords in browser variables.

An authorized owner/collaborator comments `/preview <project-id>` on an open PR to deploy exactly one selected project. Preview uses synthetic data and Development values. Production deploys from validated main and immutable selected release tags. Ask a trusted adult to review cloud permissions, secrets and production settings.
