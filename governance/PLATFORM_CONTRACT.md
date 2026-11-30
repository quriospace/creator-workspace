# Creator Workspace Platform Contract v1

This contract standardizes how projects use shared capabilities without forcing every project to use every service.

## Capability rules

| Capability | Standard | Required? | Contract |
|---|---|---:|---|
| Source and history | GitHub | Yes | One repository per creator workspace; project folders, branches, PRs and immutable release tags |
| Hosting and previews | Cloudflare Workers Static Assets + Workers Builds | Yes for hosted projects | One Worker per workspace; main is production, deliberate branch previews are review environments |
| UI framework | React + TypeScript + Vite | Default for interactive apps | Plain HTML/CSS/JS remains valid for static pages and small experiences |
| Browser automation | Playwright | Standard for interactive UI | Shared runner for repeatable tests; Playwright MCP for interactive AI browser work when connected |
| Identity and data | Supabase Auth + PostgreSQL + RLS | Optional per project | One Supabase project per creator workspace; apps opt in and use shared client/data helpers |
| CAPTCHA for public demo auth | Cloudflare Turnstile | Required before public anonymous sign-in | Token goes to Supabase Auth; secret stays in Supabase Auth settings |

## Project capability declaration

Every project records its framework and capability needs in `project.json`. Use an optional `capabilities` object:

```json
{
  "framework": "react-vite",
  "capabilities": {
    "hosting": "cloudflare-workers",
    "browser_tests": true,
    "auth": "none",
    "database": "none",
    "demo_login": false
  }
}
```

Allowed values: `auth` is `none`, `supabase-anonymous-demo` or `supabase-auth`; `database` is `none` or `supabase-postgres`; `hosting` is `cloudflare-workers` or `none`; `browser_tests` and `demo_login` are booleans. Demo login is valid only with `supabase-anonymous-demo`.

If omitted, auth and database default to off. Do not silently provision resources or enable public authentication.

## Shared integration contracts

- New React projects inherit copy-forward Supabase client and typed workspace-data helper files from `starter/react-vite/src/lib/`; they are not imported by the default starter UI.
- Supabase-enabled projects declare `@supabase/supabase-js` in their own `package.json`. Build scripts install each project’s dependencies independently. Backend-free projects do not install or import the SDK.
- Projects identify themselves with their stable project ID. The authenticated user ID always comes from the Supabase session; never accept an arbitrary owner ID from UI input.
- Generic records use `app_records` with `app_id`, `owner_id`, `record_key` and JSON `payload`. RLS is the authorization boundary.
- Projects with relational data or stronger constraints may add dedicated tables through reviewed migrations.
- Auth credentials, sessions and recovery belong to Supabase Auth. Never implement a password table.
- Anonymous demo membership is permitted only for an app explicitly marked `demo_enabled`; it does not grant membership in ordinary projects.
- Cloudflare hosts the app; it is not the database. Supabase is the identity/data provider; it is not the source repository or static host.

## Choosing an exception

A project may choose another tool when a concrete requirement justifies it. Document the reason, ownership, data boundaries, cost/limits, deployment path, tests and exit plan. Do not add a second hosting or backend provider by default.

## Agent behavior

1. Read this contract and the project capability declaration before building.
2. Detect available integrations and verify access; repository access does not imply browser, deployment or database access.
3. Use the standard starter and shared helpers first.
4. Keep unused capabilities disabled. A static project must not need Supabase configuration.
5. Treat secrets, account settings, public auth, database migrations and production deployment as adult-reviewed operations.
6. Report implemented, configured, verified and pending capabilities separately.
