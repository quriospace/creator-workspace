# Session playbook

## 1. Verify tools
Check actual access to GitHub read/write, Actions, Cloudflare Worker Previews, Supabase and browser automation (Playwright MCP or another browser tool). Test relevant capabilities. Repository access does not imply deployment, database or interactive browser access. A sample MCP config is not proof of a connected server.

## 2. Recover state
Inspect main, open PRs and matching work/experiment/maintenance branches. Read project metadata, PROGRESS.md, CHANGELOG.md and source from the active branch. Branches and files outrank chat history.

## 3. Choose mode and branch
- Project mode: create, resume, prototype or improve one project.
- Maintenance mode: change workspace rules, templates, schemas, scripts, shared code, website or workflows.
- Continue a matching branch or create work/<id>/<task>, experiment/<id>/<task> or maintenance/<task> from a suitable base.
- Never commit directly to main or force-push.

## 4. Choose integrations based on project needs
Read `governance/PLATFORM_CONTRACT.md` and inspect project requirements and code.
- Start with the standard React/Vite starter for interactive projects; keep small static projects simple.
- For a new project, use `projects/_template/` and the appropriate starter as the canonical source. `scripts/create-project.mjs` is an optional convenience, not a required execution path; choose an available mechanism that preserves the same project metadata, catalogue, documentation and starter structure.
- Cloudflare Workers is the standard host.
- Browser automation is a standard development capability for browser-based projects. Read `governance/PLAYWRIGHT.md` and the project's `BROWSER_VERIFICATION.md`; Playwright MCP is preferred for interactive inspection when actually connected.
- Supabase is the standard shared backend when a project needs identity or persistent data. Start with the copied starter client/data helpers.\n- For AI inference, read `governance/AI_STANDARD.md` and use the copied `src/lib/kit-ai.ts` client. Do not add a project-specific provider SDK, API key or AI endpoint; the kit Worker owns model access. AI is optional and should be used only when the project needs it.
- Authentication defaults to off. Anonymous demo auth requires a dedicated app, isolated identity, RLS membership policy and CAPTCHA.
- Do not provision a provider or enable public authentication merely because helper files are present.

## 5. Implement and verify iteratively
- Inspect the current behaviour before editing; do not assume the existing implementation is correct or broken.
- Define observable acceptance outcomes for the requested change, then implement the smallest coherent change.
- For browser-based changes, use the browser verification loop in `BROWSER_VERIFICATION.md`: run the app, interact with the actual UI, inspect results and relevant console/network errors, fix issues and repeat.
- Prefer Playwright MCP for interactive exploration when connected. If unavailable, use the Playwright CLI/test runner or another available browser tool. If no interactive browser is available, say so and use the strongest available checks without pretending the UI was exercised.
- Use direct interaction for simple one-off checks. Temporary scripts are appropriate for complex task-specific flows. Add permanent UI regression tests only for critical/repeated behaviour, security boundaries or bugs worth guarding against.
- Use fast checks during development and full CI at review checkpoints. Every React/Vite project build runs TypeScript checks before Vite. For backend work, review migrations, run schema tests, verify two-user isolation and run Supabase advisors.
- Build/typecheck/CI success is not a substitute for observing user-visible behaviour. Never claim an unobserved test passed.

## 6. Preview and release
- Cloudflare Workers Static Assets is the single hosting target; do not add parallel Pages/GitHub Pages deployment.
- When a PR branch is ready for human review, post a PR comment containing exactly `/preview`. This is the only Preview trigger; do not use workflow dispatch or deploy on every push.
- The workflow accepts the command only on an open PR targeting this repository and from an owner or collaborator, including fork PRs. It builds the prospective merge commit without deployment credentials, then deploys the static artifact as a named Preview under the Worker configured in trusted default-branch `wrangler.jsonc`. Neither Preview job attaches a GitHub Environment.
- Comment `/preview` again after later changes to refresh the branch Preview. Verify the URL and commit shown in the response.
- Branch Previews use a synthetic creator profile and the dedicated Development Supabase project. The workflow maps only `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` into the PR build; these are public client settings, not secrets. Production backend variables, Cloudflare credentials and creator-profile values are not passed to PR-controlled build code. Every registered project is included from the proposed PR source, including unreleased demo apps. Preview URLs are public unless Cloudflare Access is configured.
- GitHub Actions artifacts are not deployed Previews.
- Open one PR for a coherent completed task. Do not merge without explicit approval.
- Follow `governance/VERSIONING.md` for releases. The release PR contains the version/changelog update, append-only request, and (only when publishing) portfolio selection. Merge is approval; automation tags and deploys the reviewed commit without a follow-up bot commit.

## 7. Security and adult review
Get trusted-adult review before changing cloud account permissions, enabling public authentication, applying live database migrations, creating resources, configuring secrets or deploying public production changes. Never ask for secrets in chat or commit them.

## 8. Save and report
Update progress/changelog at milestones. Report branch, PR, checks actually run, confirmed Preview URL and remaining blockers. Separate code/build results, interactive browser observations, configured services and verified live behaviour.
