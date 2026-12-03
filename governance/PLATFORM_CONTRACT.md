# Creator Workspace Platform Contract v1

This is the short platform contract. Detailed setup and domain rules live in the linked guides; avoid duplicating them here.

## Standards

| Area | Standard | Rule |
|---|---|---|
| Source and history | GitHub | One repository per creator workspace; project folders, task branches, reviewed PRs and immutable release tags |
| Hosting | Cloudflare Workers Static Assets | One Worker per workspace; GitHub Actions + Wrangler own deployments |
| Interactive projects | React + TypeScript + Vite | Default for interactive work; static HTML/CSS/JS remains supported |
| Browser verification | Playwright | Sessions interactively verify changed UI; maintained E2E tests cover selected repeatable behaviour |
| Identity and data | Supabase Auth + PostgreSQL + RLS | Optional shared backend; projects use it only when requirements need accounts or persistence |
| Public demo protection | Cloudflare Turnstile | Required before enabling anonymous demo sign-in |
| AI inference | Kit AI + Cloudflare Workers AI | Optional same-origin AI API; projects use the shared client and the kit owns provider integration |

## Operating rules

- GitHub is the source of truth for code, project metadata, migrations and release history.
- No direct commits to `main`; use task branches and PRs.
- A PR must be previewable and explicitly approved before merge.
- A `main` push deploys the reviewed Production portfolio after successful validation.
- The PR comment `/preview` requests a branch Preview using Development configuration and synthetic data.
- Keep integrations optional. Do not add a backend, framework or permanent test when the project does not need one.
- Report implemented, configured, verified and pending work separately.

## Detailed guides

- [Consumer setup](CONSUMER_SETUP.md): create a consumer repo and configure GitHub, Cloudflare and Supabase.
- [Backend standard](BACKEND_STANDARD.md): Supabase schema, identity, RLS, environments and security rules.
- [Kit AI standard](AI_STANDARD.md): shared AI client, Worker API, safety, privacy, rate limits and cost boundaries.
- [Testing boundaries](TESTING.md): CI test groups and manual database checks.
- [Versioning](VERSIONING.md): project releases and portfolio publication.
- [Template sync](TEMPLATE_SYNC.md): bring generic kit improvements into consumer repositories.
