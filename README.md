# Creator Workspace Kit

An agent-first GitHub template for building, previewing and publishing creator projects.

## Start here
1. Use **Use this template** to create an independent repository.
2. Follow [consumer setup](governance/CONSUMER_SETUP.md) to connect your own Cloudflare hosting and, only if needed, Supabase backend.
3. Read `AGENTS.md` and `governance/SESSION_PLAYBOOK.md` in your AI coding session.
4. Describe an idea in ordinary language. The agent inspects project needs, builds on a branch, interactively verifies browser behaviour when browser access is available, and opens one review PR.
5. When the PR branch is ready for review, add a PR comment containing exactly `/preview`. The workflow deploys that PR branch to an isolated Cloudflare Preview and comments with its URL.
6. Merge only after review and explicit approval. Resume later from GitHub project metadata, progress notes, branches and PRs.

## Standard platform
- **GitHub:** source of truth, project folders, branches, PRs, releases and GitHub Actions environments.
- **Cloudflare Workers:** one hosting and Preview system for the portfolio and projects.
- **GitHub Actions + Wrangler:** centralized configuration, production deployment and deliberate branch Previews. The sole Preview trigger is the `/preview` PR comment.
- **React + TypeScript + Vite:** default for interactive projects; static HTML/CSS/JS remains supported.
- **Playwright:** browser automation for session-time interaction, debugging and verification, plus a selective repeatable test suite. Playwright MCP is preferred for interactive AI browser inspection when connected.
- **Supabase:** optional shared workspace identity/database service with Auth, PostgreSQL and RLS. No shared database between unrelated creators.\n- **Kit AI:** optional same-origin AI API backed by Cloudflare Workers AI. Projects use a shared client; the kit Worker owns model access, rate limits and safety defaults.

These are standardized interfaces and safe defaults, not mandatory dependencies for every project. See `governance/PLATFORM_CONTRACT.md` and `governance/AI_STANDARD.md`.

## Releases
A release PR contains the project version and changelog update, an append-only release request, and the portfolio selection when publication is requested. The merge is approval. After validation, automation creates the immutable version tag and deploys the reviewed selection; it does not push an extra portfolio commit.

## Sample project
`projects/idea-garden/` demonstrates per-visitor anonymous Auth, Turnstile CAPTCHA, Supabase persistence, RLS-protected CRUD, branch Previews and a documented browser-verification workflow. The development Preview uses synthetic data. A tag-only `0.1.0` release request is included; Idea Garden is not yet selected for the public portfolio.

## Safety and governance
- Never commit directly to `main`; use branches and PRs.
- Preview data must be synthetic. Keep secrets and personal data out of Git and browser builds.
- Public authentication, live database migrations, account permissions and production deployment require review before activation.
- Template-generated repositories are independent; updates flow through reviewed PRs.
