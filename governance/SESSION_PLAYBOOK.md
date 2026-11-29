# Session playbook

## 1. Verify tools
Check actual access to GitHub read/write, shell, Actions, Cloudflare Worker builds/previews, Supabase and Playwright browser/MCP tools. Test only relevant capabilities. Do not assume one integration grants another capability.

## 2. Recover state
- Inspect main, open PRs and matching work/experiment/maintenance branches.
- Read project.json, PROGRESS.md, CHANGELOG.md and source files from the active branch.
- Branches and files outrank chat history.

## 3. Choose mode and branch
- Project mode: create, resume, prototype or improve one project.
- Maintenance mode: change workspace rules, templates, schemas, scripts, shared code, website or workflows.
- Project branches: work/<id>/<task> or experiment/<id>/<task>.
- Maintenance branches: maintenance/<task>.
- Continue matching unfinished work; otherwise branch from latest suitable main.
- Never work on main.

## 4. Build and framework
- New interactive projects use React + TypeScript + Vite; read governance/UI_STANDARD.md.
- Existing static projects remain valid and should not be rewritten unnecessarily.
- Use the root shared toolchain. New project source lives under projects/<id>/.
- Validate metadata and registry consistency with node scripts/validate-workspace.mjs.

## 5. Commit and CI discipline
- Do not create a commit for every file edit, prompt, or intermediate experiment. Accumulate related edits and commit at meaningful task checkpoints, normally one cohesive commit per task.
- Use fast local checks during development. Run the full CI suite only when the task is ready for a review checkpoint or when a failure needs diagnosis.
- GitHub Actions validation is intentionally not triggered by every PR synchronization. It runs when a PR is opened, reopened, marked ready for review, on pushes to main, or when manually dispatched.
- To run validation on demand, open GitHub Actions, select **Validate workspace**, choose the active branch, and select **Run workflow**.
- The preview-artifact workflow is also manually dispatchable. Its artifact is diagnostic output, not a deployed Cloudflare preview.
- Cloudflare Workers Builds is separate from GitHub Actions. Do not assume a GitHub workflow dispatch starts a Cloudflare build.
- While Cloudflare automatic branch previews are enabled, Cloudflare may still build on branch pushes. Avoid unnecessary pushes. A true on-demand preview workflow requires automatic branch preview builds to be disabled and an explicit Cloudflare build trigger to be used at a checkpoint. Verify the current account configuration before promising this behavior.

## 6. Browser preview and Playwright
- Read governance/PLAYWRIGHT.md.
- Use Playwright test runner for repeatable regression checks.
- Use Playwright MCP for interactive browsing, console/network inspection and visual debugging only when the current AI client has actually connected that server.
- Use E2E_BASE_URL to point tests at a confirmed Cloudflare Worker preview.
- Inspect the actual build status and open the preview URL before reporting success.
- Preview URLs are public unless access protection is configured. Use synthetic data only.

## 7. Hosting and release
- Cloudflare Workers Static Assets is the single hosting target. Do not add GitHub Pages or Cloudflare Pages deployment paths.
- Production assets are built from immutable project tags using scripts/build-worker-assets.sh.
- Branch previews are assembled from the current branch using scripts/build-preview.sh.
- The repository's Cloudflare Workers Builds settings use build command `npm run build:worker` for production and `npm run build:preview` for previews, followed by Wrangler deploy/preview commands.
- Open one PR when the creator says work is ready. Do not merge without explicit approval.
- Follow governance/VERSIONING.md for releases.

## 8. Shared backend
- Read governance/BACKEND_STANDARD.md.
- Supabase Auth owns identities; PostgreSQL RLS enforces app and owner isolation.
- Preview builds use the development backend and synthetic accounts. Production uses a separate project before real user data.
- Browser variables are VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and VITE_SUPABASE_APP_ID. VITE_* values are public.
- Never put service-role keys or database passwords in Git, browser code or chat.
- Validate migrations with pgTAP and Supabase advisors against development before production rollout.

## 9. Template reuse
- Read governance/TEMPLATE_SYNC.md before syncing or contributing kit changes.
- The canonical template is a source repo, not an auto-updating parent. Consumer repos track their template baseline in kit/manifest.json.
- Preserve creator-owned project folders when porting kit updates upstream or downstream.

## 10. Save and report
- Update PROGRESS.md at milestones and before ending; update CHANGELOG.md for meaningful project changes.
- State only checks actually run.
- Report branch, PR, verified preview URL, check status and next step.
