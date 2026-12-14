# Agent instructions

GitHub is source of truth. Never commit directly to main or force-push; use task branches and reviewed PRs. Read governance/SESSION_PLAYBOOK.md and governance/PLATFORM_CONTRACT.md.

Projects are independent applications. Each project owns its source, dependencies, tests, build command and optional server API. Its build emits a portable dist artifact. The workspace assembler consumes those artifacts; it must not compile project source or require the project to remain inside this repository. Project imports must not reach into another project or capability by relative path.

Capabilities are opt-in, versioned reusable packages and server modules; capabilities may depend on other capabilities. Platform owns provider-neutral contracts/runtime; hosting adapter is an implementation detail. Declare project opt-ins in project.json and capability dependencies in capability.json. Do not edit a central project API registry.

The React/Vite and static-site starters are implementation choices; the project generator emits the same required metadata and documentation for both. Default React/Vite starter has no Supabase SDK. Add the supabase-data capability only when needed and bind it to a project-owned client. Authentication defaults off; anonymous demo auth requires CAPTCHA and RLS. Read BROWSER_VERIFICATION.md and verify browser changes in an available browser; never claim unobserved checks passed.

Preview is the pre-merge integration environment: a trusted `/preview` comment on an open PR triggers a build of every registered project and its pinned capabilities from the prospective PR merge commit, then deploys the assembled artifact using trusted, Preview-only bindings and Development resources. Preview is not deployed automatically by pushes, PR updates or validation completion. Read governance/PREVIEW_ENVIRONMENT.md before adding an integration. Production builds immutable portfolio-selected project releases. PR-controlled code never receives deployment credentials, and Preview must never attach Production resources. Do not merge without explicit approval. Report branch, PR, checks, Preview URL and blockers.

## Task and commit discipline

- One assigned task or review iteration produces one consolidated commit by default. Accumulate all related implementation, tests and documentation changes on the task branch; do not create incremental, file-by-file or intermediate commits.
- Complete the agreed implementation, documentation and available validation before committing. Commit only the finished task, then push it to the task branch and update its PR.
- Use the Git Data API (create blobs, one tree, one commit, then advance the branch ref with an expected-SHA check) when a task changes multiple files. Do not use separate Contents API writes for a multi-file task because each write creates a separate commit.
- Multiple commits require explicit justification and authorization. Never commit directly to `main`, force-push, or rewrite shared history.
- A new session must read and follow these instructions before making repository changes; do not rely on the user to repeat them.

## Pull request workflow

- Inspect `main`, open PRs, and matching branches before creating work. Reuse an appropriate existing PR when the task belongs to it; do not create duplicate PRs for one coherent task.
- For a new multi-step task, create a task branch and open a **draft PR** when the work is ready to be tracked. Accumulate the agreed changes and the single consolidated commit on that branch.
- Draft PR creation and draft-branch commits intentionally skip validation. When the work is ready for review, mark the PR ready for review; that event starts the relevant validation workflow. Every subsequent commit to an active PR runs the relevant validations again.
- Do not mark a PR ready merely to obtain a check run. Complete the work and review the diff first. If validation is needed while work is still draft, use an explicitly requested/manual validation path rather than changing the PR's review state.
- PR descriptions should state the purpose, proposed change, and material boundaries. Do not add speculative implementation checklists or imply approval, sequencing, or commitment when recording proposals.
- Request Preview only through the documented explicit `/preview` flow when it is actually needed. Never merge without explicit user approval.
