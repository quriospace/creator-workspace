# Creator Workspace Kit

An agent-first GitHub template for building, previewing and publishing creator projects.

## Start here
1. Use **Use this template** to create an independent repository.
2. Read `AGENTS.md` and `governance/SESSION_PLAYBOOK.md` in your AI coding session.
3. Describe an idea in ordinary language. The agent inspects project needs, builds on a branch, tests with Playwright when available and opens one review PR.
4. Use the Cloudflare Worker preview to review unfinished work; merge only after review and explicit approval.
5. Resume later from GitHub project metadata, progress notes, branches and PRs.

## Standard platform
- **GitHub:** source of truth, project folders, branches, PRs, releases and history.
- **Cloudflare Workers:** one hosting and preview system for the portfolio and projects.
- **React + TypeScript + Vite:** default for interactive projects; static HTML/CSS/JS remains supported.
- **Playwright:** standard browser test runner; optional Playwright MCP for interactive AI browser inspection.
- **Supabase:** optional shared workspace identity/database service with Auth, PostgreSQL and RLS. No shared database between unrelated creators.

These are standardized interfaces and safe defaults, not mandatory dependencies for every project. See `governance/PLATFORM_CONTRACT.md`.

## Sample project
`projects/idea-garden/` demonstrates CRUD, per-visitor anonymous demo identity, Supabase persistence, RLS membership, Cloudflare preview hosting and Playwright coverage. Live demo login remains gated until the development Supabase migration, anonymous Auth and Turnstile CAPTCHA are reviewed and configured.

## Safety and governance
- Never commit directly to `main`; use branches and PRs.
- Preview data must be synthetic. Keep secrets and personal data out of Git and browser builds.
- Public authentication, live database migrations, account permissions and production deployment require trusted-adult review.
- Template-generated repositories are independent; updates flow through reviewed PRs.
