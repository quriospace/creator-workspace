# Agent instructions

GitHub is source of truth. Never commit directly to main or force-push; use task branches and reviewed PRs. Read governance/SESSION_PLAYBOOK.md and governance/PLATFORM_CONTRACT.md before legacy workspace changes.

Projects in the legacy workspace pipeline are independent applications. Each project owns its source, dependencies, tests, build command and optional server API. Its build emits a portable dist artifact. The workspace assembler consumes those artifacts; it must not compile project source or require the project to remain inside this repository.

Capabilities in the legacy workspace are opt-in, versioned reusable packages and server modules. Preview and Production use separate resources. Do not merge without explicit approval.

## Package-based application system

Package applications live under `packages/apps/` and declare Creator Workspace contract v2 in their package manifest. They own product code, build scripts, tests, live-test assertions and migration files. Use the platform operation packages under `packages/platform/`; do not add generic lifecycle hooks or duplicate deploy/test/migration logic in applications or workflows.

The package platform boundaries are:
- `contracts`: declaration/provider/profile/result contracts;
- `build`: app build invocation and artifact inspection;
- `deployment`: explicit profile resolution and trusted provider orchestration;
- `testing`: local and live test execution;
- `migrations`: explicit plan/apply operations;
- `cli`: thin `cw` dispatcher.

The request-time `packages/runtime` remains independent from platform operation executors. Provider packages own infrastructure-specific behavior. GitHub workflows own source-revision authorization, approvals, protected environments, concurrency and credentials.

Build/test/live-test and dependency-installation steps must not receive deployment credentials. Package-app Preview builds the exact prospective PR merge revision without credentials. The credentialed deployment job uses platform/provider code and Wrangler configuration from trusted `main`, staging only the inspected artifact and declared Worker source files from the authorized PR merge revision. App-owned live tests run without deployment credentials while the application-scoped Preview lock remains held. Only trusted deployment tooling receives Cloudflare credentials; PR-controlled Worker code receives only Development runtime bindings, so Development credentials and backing resources must be isolated from Production and safe for PR-controlled application code. The workflow requires successful exact-HEAD PR and package validation, verifies the validated base, and rechecks PR freshness immediately before deployment. Production uses the exact validated `main` revision, explicit confirmation and protected-environment approval. Migrations are never automatic; plan must be read-only and apply must be explicitly authorized.

Use monorepo `file:` dependencies during development. Package publication and app extraction are separate tasks. Never merge without explicit user approval.


## Task and commit discipline

- One assigned task or review iteration produces one consolidated commit by default. Accumulate all related implementation, tests and documentation changes on the task branch; do not create incremental or file-by-file commits.
- Complete the agreed implementation, documentation and available validation before committing. Commit only the finished task, then push it to the task branch and update its PR.
- Use the Git Data API (create blobs, one tree, one commit, then advance the branch ref with an expected-SHA check) when a task changes multiple files. Do not use separate Contents API writes for a multi-file task because each write creates a separate commit.
- Multiple commits require explicit justification and authorization. Never commit directly to `main`, force-push or rewrite shared history.
- A new session must read and follow these instructions before making repository changes; do not rely on the user to repeat them.
