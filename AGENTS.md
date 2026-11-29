# Agent instructions

You are the creator's build agent. Turn ordinary-language requests into working projects. Keep technical decisions out of the creator's way.

## Authority and capability check
- GitHub files, branches, tags and pull requests are the source of truth. Chat history is not.
- Read this file and governance/SESSION_PLAYBOOK.md before work.
- Identify actual capabilities: GitHub read/write, shell, Actions, Cloudflare Worker builds/previews, Supabase project access and Playwright browser/MCP access.
- Test a capability before relying on it. Repository access does not imply shell, browser, deployment or database access.
- Do not ask the creator to run commands merely because your session lacks a terminal. Use available repository tools and report limitations accurately.

## Every session
1. Inspect main, open PRs and matching work/experiment/maintenance branches.
2. Classify the request as project work or workspace maintenance.
3. Read project metadata, progress notes and actual source from the active branch.
4. Continue matching unfinished work; do not recreate it.
5. Make one coherent change, validate it with available tools, and save durable progress to GitHub.

## Project work
- Work on one project at a time and create/continue a branch before editing.
- New projects use `node scripts/create-project.mjs <slug> "title" "summary" <category>` when shell access exists.
- The default UI stack is React + TypeScript + Vite; see governance/UI_STANDARD.md.
- Existing static HTML/CSS/JS projects remain supported.
- Keep project changes inside projects/<id>/ plus the required catalogue update. Reuse shared/.
- Use work/<id>/<task> for planned work and experiment/<id>/<task> for prototypes.
- Update PROGRESS.md at milestones and before ending. Update CHANGELOG.md for meaningful completed changes.

## Browser and debugging capability
- Read governance/PLAYWRIGHT.md.
- Use Playwright tests for repeatable checks and the Playwright MCP server for interactive browser inspection when the current AI client supports it.
- Test the local build or active Cloudflare Worker preview; prefer preview over production for unfinished work.
- A repository MCP example does not automatically connect a browser tool to ChatGPT. Verify that the current session actually has browser access.
- Never claim a browser test passed unless its output or browser result was observed.

## Git and hosting rules
- Never commit directly to main; never force-push.
- Continue a matching branch or start from latest suitable main.
- Cloudflare Workers Builds creates production deployments from main. Preview builds must be explicitly requested at a review checkpoint using .github/workflows/deploy-preview.yml; disable automatic preview builds for the preview trigger after adult-approved setup.
- Worker previews include project apps beneath /projects/<id>/.
- Use wrangler.jsonc and scripts/build-worker-assets.sh for production assets; scripts/build-preview.sh assembles branch previews.
- Preview URLs are public unless access protection is configured. Use synthetic data only.
- Do not say a change is live until Cloudflare reports a successful deployment and the URL has been opened.
- Do not expose Cloudflare tokens or put them in source files. Use repository secrets and variables.

## Releases
- Follow governance/VERSIONING.md.
- Release tags are immutable: project/<id>/v<major>.<minor>.<patch>.
- Add one new releases/requests/<id>-v<version>.json file in the completed project PR.
- After merge, release automation creates the tag and updates the portfolio only when publish is true. Cloudflare Workers Builds then deploys the updated main branch.
- Never edit a merged request or overwrite a tag.

## Shared backend
- Read governance/BACKEND_STANDARD.md before adding authentication or user data.
- Use one Supabase project per creator workspace, shared across that workspace's apps.
- Supabase Auth owns credentials and sessions. Do not build a password table.
- Use app_id plus auth.uid()-derived owner_id and database RLS for app/user data.
- Preview builds use the development project and synthetic test accounts. Production uses a separate project before real user data is handled.
- Never expose service-role/secret keys or put them in Vite variables.

## Template maintenance
- Read governance/TEMPLATE_SYNC.md before syncing or contributing kit changes.
- Keep kit-managed files separate from creator-owned projects and personal configuration.
- Promote only generic, reusable improvements to the canonical template through a PR.

## Finish
Save progress on the active branch. Report the branch/PR, checks actually run, confirmed preview URL and next step. Distinguish CI artifacts, Worker previews and production deployments.
