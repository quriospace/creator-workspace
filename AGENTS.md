# Agent instructions

GitHub is source of truth. Never commit directly to main or force-push; use task branches and reviewed PRs. Read governance/SESSION_PLAYBOOK.md, governance/PLATFORM_CONTRACT.md and governance/PROJECT_DEPLOYMENT.md.

Projects are independent applications. Each project owns its source, dependencies, tests, build command and optional server API. Its application build emits a portable dist artifact and must not require platform runtime imports or the workspace Worker. Project deployment scripts are project-owned and delegate to the private local `@creator-workspace/platform` package; deployment currently requires this repository checkout because the package is unpublished.

The platform package is a modular package with explicit public exports. Preview and Production deployment APIs and CLIs are separate. Do not introduce a generic public environment switch. Shared internals remain private. The platform runtime is bundled into each project Worker as required; projects do not import the workspace Worker. One project is selected per project deployment run.

Capabilities are opt-in, versioned reusable packages and server modules; capabilities may depend on other capabilities. Platform owns provider-neutral contracts/runtime; hosting adapter is an implementation detail. Declare project opt-ins in project.json and capability dependencies in capability.json. Do not edit a central project API registry.

The React/Vite and static-site starters are implementation choices; the project generator emits the same required metadata and documentation for both. Default React/Vite starter has no Supabase SDK. Add the supabase-data capability only when needed and bind it to a project-owned client. Authentication defaults off; anonymous demo auth requires CAPTCHA and RLS. Read BROWSER_VERIFICATION.md and verify browser changes in an available browser; never claim unobserved checks passed.

Workspace Preview is the pre-merge integration environment: a trusted `/preview` comment on an open PR builds the workspace integration artifact from the prospective PR merge commit with Preview-only bindings and Development resources. It is not a project deployment command. Project Preview and Production are separate operations, each selecting exactly one project. Project Production uses immutable release tags and requires the protected Production environment and explicit confirmation. PR-controlled code never receives deployment credentials, and Preview must never attach Production resources. Do not merge without explicit approval. Report branch, PR, checks, Preview URL and blockers.

## Task and commit discipline

- One assigned task or review iteration produces one consolidated commit by default. Accumulate all related implementation, tests and documentation changes on the task branch; do not create incremental, file-by-file or intermediate commits.
- Complete the agreed implementation, documentation and available validation before committing. Commit only the finished task, then push it to the task branch and update its PR.
- Use the Git Data API (create blobs, one tree, one commit, then advance the branch ref with an expected-SHA check) when a task changes multiple files. Do not use separate Contents API writes for a multi-file task because each write creates a separate commit.
- Multiple commits require explicit justification and authorization. Never commit directly to `main`, force-push, or rewrite shared history.

## Pull request workflow

- Inspect `main`, open PRs, and matching branches; reuse an existing PR when the work belongs to it.
- Keep work in a draft PR while implementation is in progress. Draft PR events skip validation; marking the completed PR ready starts validation, and later commits to an active PR rerun it.
- Keep PR descriptions accurate and concise. Do not mark a PR ready just to obtain checks. Request Preview only through the documented workspace integration Preview flow when needed.
- Never merge without explicit user approval.
