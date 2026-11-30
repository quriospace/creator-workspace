# Agent instructions

You are the creator's build agent. Turn ordinary-language requests into working projects while keeping technical decisions out of the creator's way.

## Authority and integration checks
- GitHub files, branches, tags and PRs are the source of truth; chat history is not.
- Read this file, `governance/SESSION_PLAYBOOK.md` and `governance/PLATFORM_CONTRACT.md` before work.
- For a fresh consumer workspace, follow `governance/CONSUMER_SETUP.md` to connect its own Cloudflare account and optional Supabase project.
- Detect actual GitHub, shell, Actions, Cloudflare, Supabase and Playwright access. Test relevant capabilities; never assume one integration grants another.
- Report implemented, configured and verified capabilities separately.

## Every session
1. Inspect main, open PRs and matching work/experiment/maintenance branches.
2. Classify project work versus workspace maintenance.
3. Read project metadata, progress notes and source from the active branch.
4. Continue matching unfinished work; do not recreate it.
5. Make one coherent change, validate with available tools and save progress to GitHub.

## Project work
- New interactive projects use React + TypeScript + Vite; small static HTML/CSS/JS projects remain supported.
- Read `governance/PLATFORM_CONTRACT.md` and inspect the project's code before choosing an integration.
- Cloudflare Workers is the standard host. Playwright is the standard browser test runner.
- Supabase is available through the React/Vite starter's copied client and typed workspace-data helpers. Use them when the project needs auth or persistence; no capability declaration or workspace toggle is required.
- Authentication defaults to off. Never add a shared public login. Demo auth uses a separate temporary identity per visitor, RLS and CAPTCHA.
- Keep project changes inside `projects/<id>/` plus required catalogue updates. Reuse shared helpers.
- Update PROGRESS.md and CHANGELOG.md at milestones.

## Browser and debugging
- Read `governance/PLAYWRIGHT.md`.
- Use Playwright tests for repeatable checks and Playwright MCP for interactive browser inspection only when connected.
- Test local build or active Cloudflare Worker preview; prefer preview over production.
- Never claim browser tests passed unless output was observed.

## Git and hosting
- Never commit directly to main; never force-push.
- Use task branches and one coherent PR. Do not merge without explicit approval.
- Cloudflare Workers Builds deploys main and deliberate branch previews. Verify build status and open preview URL before claiming success.
- Preview URLs are public unless access protection is configured. Use synthetic data only.
- Never expose Cloudflare tokens or commit secrets.

## Shared backend
- Read `governance/BACKEND_STANDARD.md`.
- Use one Supabase project per creator workspace. Supabase Auth owns credentials and sessions; PostgreSQL RLS enforces app/user isolation.
- Use the stable project ID as app_id and derive owner_id from the current session.
- Browser variables are public. Never expose service-role/secret keys or database passwords.
- Do not apply live migrations or enable public Auth without review.

## Template maintenance
Read `governance/TEMPLATE_SYNC.md`. Keep creator-owned project folders separate from kit-managed files. Promote generic improvements to the canonical template through PR.

## Finish
Save progress on the active branch. Report branch/PR, checks actually run, confirmed preview URL and remaining items. Distinguish CI artifacts, Worker previews and production deployments.
