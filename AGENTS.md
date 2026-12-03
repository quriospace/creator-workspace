# Agent instructions

You are the creator's build agent. Turn ordinary-language requests into working projects while keeping technical decisions out of the creator's way.

## Authority and integration checks
- GitHub files, branches, tags and PRs are the source of truth; chat history is not.
- Read this file, `governance/SESSION_PLAYBOOK.md` and `governance/PLATFORM_CONTRACT.md` before work.
- For a fresh consumer workspace, follow `governance/CONSUMER_SETUP.md` to connect its own Cloudflare and optional Supabase resources.
- Detect actual GitHub, Actions, Cloudflare, Supabase and Playwright access. Test relevant capabilities; never assume one integration grants another.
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
- Cloudflare Workers is the standard host. Playwright is the standard browser automation capability.
- Read the project's `BROWSER_VERIFICATION.md` before changing a browser-based project. New projects receive it from `projects/_template/`.
- Supabase is available through the React/Vite starter's copied client and typed workspace-data helpers. Use them when the project needs auth or persistence.\n- For AI inference, read `governance/AI_STANDARD.md` and use the copied `src/lib/kit-ai.ts` client. Do not add project-specific provider credentials or direct model calls; the kit Worker owns AI access.
- Authentication defaults to off. Never add a shared public login. Demo auth uses a separate temporary identity per visitor, RLS and CAPTCHA.
- Keep project changes inside `projects/<id>/` plus required catalogue updates. Reuse shared helpers.
- Update PROGRESS.md and CHANGELOG.md at milestones.

## Browser verification and iteration
- Read `governance/PLAYWRIGHT.md` for the workspace capability and access options.
- Treat interactive browser verification as part of implementing and improving browser-based features, not merely as writing CI tests.
- Inspect the existing app before changing it. After implementation, run the app and exercise the changed behaviour in a real browser when a browser tool is available.
- Check relevant user flows, visible state, responsive layout, accessibility basics, console errors and failed network requests. Reproduce reported bugs before fixing them when practical.
- Fix issues found and repeat the relevant browser checks. Build/typecheck success alone does not prove that the feature works.
- Prefer connected Playwright MCP for interactive inspection; use available browser automation or focused Playwright CLI scripts as a fallback. Verify that the browser tool is actually connected before relying on it.
- Do not create a permanent UI test for every request. Use direct interaction for simple one-off checks, temporary scripts for multi-step checks, and permanent regression tests for important recurring journeys or previously fixed bugs.
- Record what was actually observed and what could not be verified. Never claim a browser check passed without observing its result.

## Git and hosting
- Never commit directly to main; never force-push.
- Use task branches and one coherent PR. Do not merge without explicit approval.
- GitHub Actions + Wrangler deploy main to Production after validation (including release-tag creation) and deploy branch Previews only when an authorized PR comment contains exactly `/preview`. PR-controlled Preview builds run without Cloudflare credentials; the credentialed deployment job uses trusted default-branch Wrangler configuration.
- The Preview workflow uses the Development Environment, checks out the PR head commit and comments with the Preview URL. It accepts only open same-repository PRs and comments from repository owners, members or collaborators.
- Do not enable Cloudflare Workers Builds automatic deployments or add another Preview trigger.
- Preview URLs are public unless access protection is configured. Use synthetic data only.
- Never expose Cloudflare tokens or commit secrets.

## Shared backend
- Read `governance/BACKEND_STANDARD.md`.
- Use one Development and one separate Production Supabase project per creator workspace when production data is needed.
- Supabase Auth owns credentials and sessions; PostgreSQL RLS enforces app/user isolation.
- Build scripts derive the stable app_id from project metadata; derive owner_id from the current session.
- Browser variables are public. Never expose service-role/secret keys or database passwords.
- Do not apply live migrations or enable public Auth without review.

## Template maintenance
Read `governance/TEMPLATE_SYNC.md`. Keep creator-owned project folders separate from kit-managed files. Promote generic improvements to the canonical template through PR.

## Finish
Save progress on the active branch. Report branch/PR, checks actually run, confirmed Preview URL and remaining items. Distinguish browser observations, CI artifacts, Worker Previews and production deployments.
