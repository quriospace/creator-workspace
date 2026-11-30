# Creator Workspace Platform Contract v1

This contract standardizes tools and project structure while keeping integrations optional when a project does not need them.

## Platform standards

| Area | Standard | Contract |
|---|---|---|
| Source and history | GitHub | One repository per creator workspace; project folders, branches, PRs and immutable release tags |
| Hosting and deployment | Cloudflare Workers Static Assets + GitHub Actions/Wrangler | One Worker per workspace; main deploys production, PR comment `/preview` triggers branch Previews |
| UI framework | React + TypeScript + Vite | Default for interactive projects; plain HTML/CSS/JS remains valid for static pages and small experiences |
| Browser automation | Playwright | Shared runner for repeatable browser tests; Playwright MCP is optional interactive AI browser access |
| Identity and data | Supabase Auth + PostgreSQL + RLS | Shared backend per creator workspace, available to projects that need sign-in or persistent user data |
| CAPTCHA for public demo auth | Cloudflare Turnstile | Required before public anonymous sign-in; secret stays in Supabase Auth settings |

## Shared integration files

- The React/Vite starter contains the Supabase client and typed workspace-data helpers in `src/lib/`.
- Project initialization copies these helpers into every new React/Vite project.
- The default starter UI does not import the helpers or require Supabase environment variables.
- Helpers are copy-forward snapshots. Update the starter and copy reviewed changes into existing projects deliberately.
- Each React/Vite project owns its build dependencies and a TypeScript check. CI and deployment builds type-check before Vite builds.
- The build scripts derive `VITE_SUPABASE_APP_ID` from each project's metadata. It is never a global environment setting.
- Projects identify themselves with their stable project ID. The authenticated user ID always comes from the Supabase session; never accept an arbitrary owner ID from UI input.
- Generic records use `app_records` with `app_id`, `owner_id`, `record_key` and JSON `payload`. RLS is the authorization boundary.
- Auth credentials, sessions and recovery belong to Supabase Auth. Never implement a password table.

## Provider ownership

- GitHub is the source of truth for code, SQL migrations, configuration and release history.
- GitHub Environments own build-time public values for Development and Production.
- GitHub Actions is the only build/deployment controller. Do not also enable Cloudflare Workers Builds automatic deployments.
- Cloudflare Workers hosts the portfolio and project assets; it is not the database.
- Supabase provides Auth, PostgreSQL, RLS and later Edge Functions. Each independent creator workspace owns its own Supabase project.
- Cloudflare Turnstile protects public anonymous demo sign-in. Its secret belongs only in Supabase Auth settings.
- Static projects do not need Supabase credentials or imports.

## Agent behavior

1. Read this contract and inspect the project's actual requirements and code before choosing an integration.
2. Detect available integrations and verify access; repository access does not imply browser, deployment or database access.
3. Use the copied starter helpers first when a project needs Supabase.
4. Derive the app ID from project metadata during each build.
5. Use the Development GitHub Environment for PR-comment branch Previews and Production for main deployments.
6. Report implemented, configured, verified and pending work separately.
