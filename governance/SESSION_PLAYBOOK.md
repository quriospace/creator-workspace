# Session playbook

## 1. Verify tools
Check actual access to GitHub read/write, shell, Actions, Cloudflare Worker builds/previews, Supabase and Playwright browser/MCP tools. Test relevant capabilities. A repository connection does not imply browser, deployment or database access.

## 2. Recover state
Inspect main, open PRs and matching work/experiment/maintenance branches. Read project metadata, PROGRESS.md, CHANGELOG.md and source from the active branch. Branches and files outrank chat history.

## 3. Choose mode and branch
- Project mode: create, resume, prototype or improve one project.
- Maintenance mode: change workspace rules, templates, schemas, scripts, shared code, website or workflows.
- Continue a matching branch or create work/<id>/<task>, experiment/<id>/<task> or maintenance/<task> from a suitable base.
- Never commit directly to main or force-push.

## 4. Choose integrations based on project needs
Read `governance/PLATFORM_CONTRACT.md` and inspect the project's requirements and code.
- Start with the standard React/Vite starter for interactive projects; keep small static projects simple.
- Cloudflare Workers is the standard host and preview route.
- Playwright is the standard browser test runner; Playwright MCP is optional interactive browser access when actually connected.
- Supabase is the standard shared backend when the project needs identity or persistent data. Start with the copied starter client/data helpers.
- Authentication defaults to off. Anonymous demo auth requires a dedicated app, isolated identity, RLS membership policy and CAPTCHA.
- Do not provision a provider or enable public authentication merely because the helper files are present.

## 5. Build and validate
Use fast checks during development and full CI at review checkpoints. Run local project build/typecheck and Playwright tests when available. For backend work, review migrations, run schema tests, verify two-user isolation and run Supabase advisors. Never claim an unobserved test passed.

## 6. Preview and release
- Cloudflare Workers Static Assets is the single hosting target; do not add parallel Pages/GitHub Pages deployment.
- Branch previews are for synthetic data only. Verify Cloudflare's final build status and open the URL.
- GitHub Actions artifacts are not deployed previews.
- Open one PR for a coherent completed task. Do not merge without explicit approval.
- Follow `governance/VERSIONING.md` for releases.

## 7. Security and adult review
Get trusted-adult review before changing cloud account permissions, enabling public authentication, applying live database migrations, creating resources, configuring secrets or deploying public production changes. Never ask for secrets in chat or commit them.

## 8. Save and report
Update progress/changelog at milestones. Report branch, PR, checks actually run, confirmed preview URL and remaining blockers. Separate implemented code, configured services and verified live behavior.
