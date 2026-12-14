# Project workflow

Projects live in `projects/<id>/` in this workspace, but each directory is also a standalone repository boundary. A project owns its `project.json`, package manifest, source, assets, tests, build script and optional `server/index.ts`. It must build from its own directory using only its declared dependencies. The build emits `dist/index.html`, static assets, `dist/project.json`, and optional self-contained `dist/server.js`.

Create a project on a branch with `node scripts/create-project.mjs <slug> "<title>" "<summary>" [category]`. New projects start without capability dependencies. The scaffold includes an empty project API module and a self-contained build command. Run `npm install`, `npm run typecheck`, and `npm run build` inside the project to verify it independently.

Add capability IDs to `project.json` when needed. Client capabilities are consumed through their versioned package names, never relative imports into the workspace. The workspace builder may resolve a local package copy while building here; an extracted project uses the same package name/version from its package registry. Publish a capability package before relying on it from an independently extracted repository.

Capabilities live in `capabilities/<id>/`; their manifest declares client/server entry points, client package name/dependencies and other capability dependencies. Server services are injected by the runtime. Do not hand-edit a central project registry or copy capability internals.

Search matching branches and open PRs before starting. Work on a task branch, keep the change set focused, and use one consolidated commit for the completed task. Use a draft PR while changes are being assembled; draft creation and draft commits skip validation. Review the full diff and update documentation and the PR description before marking the PR ready. The ready-for-review event starts validation; subsequent commits to an active PR trigger validation again. Do not use a checklist in a proposal-recording PR unless the proposal is explicitly an execution plan. Never commit directly to `main` or merge without explicit approval.

## Project security features

Project manifests default to Turnstile protection for project pages and project APIs. A project may explicitly opt out with `features.turnstile: false`. Login and anonymous login are independent opt-in features and default to false (`features.login` and `features.anonymous_login`). Supabase Data helpers default both auth modes to disabled; project code passes its manifest values into the helper. Shared capability APIs use the most restrictive Turnstile policy among their consuming projects. Turnstile proves only that a visitor passed a bot challenge, not their identity; sensitive operations still require real authentication and RLS. These feature settings remain in the extracted project manifest. Projects retain their own UI, auth-provider configuration and dependencies; the workspace gate is a hosting adapter, not a project runtime dependency.

## Project metadata

`projects/<id>/project.json` is the canonical project manifest. Its required `framework` value is exactly `react-vite` or `static-site`, matching the selected starter. `react-vite` requires Vite configuration, React entry/components, styles and TypeScript configuration. `static-site` requires `index.html`, `styles.css` and `app.js`. Both own `package.json`, `scripts/build.mjs` and `server/index.ts` and emit the same portable artifact contract.

`projects/index.json` is deliberately a small discovery registry containing only each project ID, title and current version. Do not duplicate framework, status, category or summary there; those belong in `project.json`. `releases/portfolio.json` is the Production deployment selection, pinning project ID, version and immutable tag. The build generates a separate public catalogue at `_site/portfolio/portfolio.json`; that generated output is not workspace source configuration.
