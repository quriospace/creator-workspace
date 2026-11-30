# Creator Workspace Platform Contract v1

This contract standardizes the tools and project structure while keeping optional services easy to use when a project needs them.

## Platform standards

| Area | Standard | Contract |
|---|---|---|
| Source and history | GitHub | One repository per creator workspace; project folders, branches, PRs and immutable release tags |
| Hosting and previews | Cloudflare Workers Static Assets + Workers Builds | One Worker per workspace; main is production, deliberate branch previews are review environments |
| UI framework | React + TypeScript + Vite | Default for interactive projects; plain HTML/CSS/JS remains valid for static pages and small experiences |
| Browser automation | Playwright | Shared runner for repeatable browser tests; Playwright MCP is optional interactive AI browser access |
| Identity and data | Supabase Auth + PostgreSQL + RLS | Shared backend per creator workspace, available to projects that need sign-in or persistent user data |
| CAPTCHA for public demo auth | Cloudflare Turnstile | Required before public anonymous sign-in; secret stays in Supabase Auth settings |

## Shared integration files

- The React/Vite starter already contains the Supabase client and typed workspace-data helpers in `src/lib/`.
- Project initialization copies these helpers into every new React/Vite project. A session can use them whenever the project needs authentication or persistence; no workspace toggle or project capability declaration is required.
- The React/Vite starter includes `@supabase/supabase-js`, so the helpers are ready to use and type-check. The default starter UI does not import them or require Supabase environment variables.
- Helpers are copied forward into each project. Released projects do not depend on mutable starter files; update the starter and copy reviewed changes into existing projects deliberately.
- Projects identify themselves with their stable project ID. The authenticated user ID always comes from the Supabase session; never accept an arbitrary owner ID from UI input.
- Generic records use `app_records` with `app_id`, `owner_id`, `record_key` and JSON `payload`. RLS is the authorization boundary.
- Projects with relational data or stronger constraints may add dedicated tables through reviewed migrations.
- Auth credentials, sessions and recovery belong to Supabase Auth. Never implement a password table.
- Anonymous demo membership is permitted only for an app explicitly registered with `demo_enabled=true`; it does not grant membership in ordinary projects.

## Provider ownership

- GitHub is the source of truth for code, SQL migrations, configuration and release history.
- Cloudflare Workers hosts the portfolio and project assets; it is not the database.
- Supabase provides Auth, PostgreSQL, RLS and later Edge Functions. Each independent creator workspace owns its own Supabase project. Never point unrelated creators at one shared database.
- Cloudflare Turnstile protects public anonymous demo sign-in. Its secret belongs only in Supabase Auth settings.
- Static projects do not need Supabase credentials or imports. The helper files may exist unused.

## Agent behavior

1. Read this contract and inspect the project's actual requirements and code before choosing an integration.
2. Detect available integrations and verify access; repository access does not imply browser, deployment or database access.
3. Use the copied starter helpers first when a project needs Supabase.
4. If a project begins using Supabase, configure that project's environment and migrations as required. Do not add a workspace-wide enable/disable switch.
5. Report implemented, configured, verified and pending work separately.
