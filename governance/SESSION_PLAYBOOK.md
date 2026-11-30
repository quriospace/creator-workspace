# Session playbook

## 1. Verify tools
Check actual access to GitHub read/write, Actions, Cloudflare Worker Previews, Supabase and Playwright browser/MCP tools. Test relevant capabilities. Repository access does not imply deployment or database access.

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
- Cloudflare Workers is the standard host.
- Playwright is the standard browser test runner; Playwright MCP is optional interactive browser access when actually connected.
- Supabase is the standard shared backend when a project needs identity or persistent data. Start with the copied starter client/data helpers.
- Authentication defaults to off. Anonymous demo auth requires a dedicated app, isolated identity, RLS membership policy and CAPTCHA.
- Do not provision a provider or enable public authentication merely because helper files are present.

## 5. Build and validate
Use fast checks during development and full CI at review checkpoints. Every React/Vite project build runs TypeScript checks before Vite. For backend work, review migrations, run schema tests, verify two-user isolation and run Supabase advisors. Never claim an unobserved test passed.

## 6. Preview and release
- Cloudflare Workers Static Assets is the single hosting target; do not add parallel Pages/GitHub Pages deployment.
- When a PR branch is ready for human review, post a PR comment containing exactly `/preview`. This is the only Preview trigger; do not use workflow dispatch or deploy on every push.
- The workflow accepts the command only on an open same-repository PR and from an owner, member or collaborator. It builds the exact PR head without deployment credentials, then deploys the static artifact using trusted default-branch Wrangler configuration and the Development GitHub Environment.
- Comment `/preview` again after later changes to refresh the branch Preview. Verify the URL and commit shown in the response.
- Branch Previews use Development values and synthetic data only. Preview URLs are public unless Cloudflare Access is configured.
- GitHub Actions artifacts are not deployed Previews.
- Open one PR for a coherent completed task. Do not merge without explicit approval.
- Follow `governance/VERSIONING.md` for releases. The release PR contains the version/changelog update, append-only request, and (only when publishing) portfolio selection. Merge is approval; automation tags and deploys the reviewed commit without a follow-up bot commit.

## 7. Security and adult review
Get trusted-adult review before changing cloud account permissions, enabling public authentication, applying live database migrations, creating resources, configuring secrets or deploying public production changes. Never ask for secrets in chat or commit them.

## 8. Save and report
Update progress/changelog at milestones. Report branch, PR, checks actually run, confirmed Preview URL and remaining blockers. Separate implemented code, configured services and verified live behavior.
