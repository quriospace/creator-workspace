# Agent instructions

GitHub is source of truth. Never commit directly to main or force-push; use task branches and reviewed PRs. Read governance/SESSION_PLAYBOOK.md, governance/PLATFORM_CONTRACT.md and governance/PROJECT_DEPLOYMENT.md.

Projects are independent applications. Each project owns its source, dependencies, tests, build command, optional server API, and static `wrangler.jsonc` Production plus `wrangler.preview.jsonc` Preview configs. Both starters include these files. Never generate Worker configs; the platform copies them into the artifact and trusted validation enforces the allowed fields and bindings. Its application build emits a portable dist artifact and must not require platform runtime imports or the workspace Worker. Project scripts keep their intent names (`build:preview`, `deploy:preview`, etc.) and delegate to root orchestration. Root calls the platform's explicit Worker commands (`platform:build:worker:preview`, `platform:build:worker:production`, `platform:deploy:worker:preview`, `platform:deploy:worker:production`); do not invent shortened aliases. Project source preparation, application assembly and Worker assembly must require exactly one project ID. All generated workspace files belong under `_output/`; use `scripts/build-output-paths.mjs` as the canonical path definition. Root build scripts are named for their artifact (`build-project-app.mjs`, `build-project-worker.mjs`, `build-project-site.sh`, `build-site-worker.sh`) and must not create parallel `_src`, `_build`, `_site` or `_project-workers` roots. Do not reintroduce bulk project Worker builds or deployments. Project deployment scripts delegate to the private local `@creator-workspace/platform` package; deployment currently requires this repository checkout because the package is unpublished.

The platform package is a modular package with explicit public exports. Preview and Production deployment APIs and CLIs are separate. Do not introduce a generic public environment switch. Shared internals remain private. The platform runtime is bundled into each project Worker as required; projects do not import the workspace Worker. One project is selected per project deployment run.

Capabilities are opt-in, versioned reusable packages and server modules; capabilities may depend on other capabilities. Platform owns provider-neutral contracts/runtime; hosting adapter is an implementation detail. Declare project opt-ins in project.json and capability dependencies in capability.json. Do not edit a central project API registry.

The React/Vite and static-site starters are implementation choices; the project generator emits the same required metadata and documentation for both. Default React/Vite starter has no Supabase SDK. Add the supabase-data capability only when needed and bind it to a project-owned client. Authentication defaults off; anonymous demo auth requires CAPTCHA and RLS. Read BROWSER_VERIFICATION.md and verify browser changes in an available browser; never claim unobserved checks passed.

Project Preview is requested with `/deploy-preview <project-id>` on an open PR. Each Preview and Production run builds and deploys exactly one selected project and its pinned capability closure; there are no workspace-wide project Worker deployment workflows. Production uses an immutable project release tag and requires the protected Production environment and explicit confirmation. PR-controlled code never receives deployment credentials, and Preview must never attach Production resources. Do not merge without explicit approval. Report branch, PR, checks, Preview URL and blockers.

## Task and commit discipline

- One assigned task or review iteration produces one consolidated commit by default. Accumulate all related implementation, tests and documentation changes on the task branch; do not create incremental, file-by-file or intermediate commits.
- Complete the agreed implementation, documentation and available validation before committing. Commit only the finished task, then push it to the task branch and update its PR.
- Use the Git Data API (create blobs, one tree, one commit, then advance the branch ref with an expected-SHA check) when a task changes multiple files. Do not use separate Contents API writes for a multi-file task because each write creates a separate commit.
- Multiple commits require explicit justification and authorization. Never commit directly to `main`, force-push, or rewrite shared history.

## Pull request workflow

- Inspect `main`, open PRs, and matching branches; reuse an existing PR when the work belongs to it.
- Keep work in a draft PR while implementation is in progress. Draft PR events skip validation; marking the completed PR ready starts validation, and later commits to an active PR rerun it.
- Keep PR descriptions accurate and concise. Do not mark a PR ready just to obtain checks. Request a project Preview with `/deploy-preview <project-id>` when needed.
- Never merge without explicit user approval.
