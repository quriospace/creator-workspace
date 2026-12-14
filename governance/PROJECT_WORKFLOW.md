# Project workflow

Projects live in `projects/<id>/` in this workspace, but each directory is also a standalone application build boundary. A project owns its `project.json`, package manifest, source, assets, tests, build script, optional `server/index.ts`, `wrangler.jsonc` Production config and `wrangler.preview.jsonc` Preview config. It must build from its own directory using only its declared dependencies. The build emits `dist/index.html`, static assets, `dist/project.json`, and optional self-contained `dist/server.js`.

Create a project on a branch with `node scripts/create-project.mjs <slug> "<title>" "<summary>" [category]`. New projects start without capability dependencies. The scaffold includes project-specific static Wrangler configs plus `build:preview`, `build:production`, `deploy:preview`, and `deploy:production` commands. Run `npm install`, `npm run typecheck`, and `npm run build` inside the project to verify its application build.

## Deployment ownership

Project scripts delegate to root-owned orchestration; they do not call platform-internal files or infer the project inside the platform package. Root orchestration selects exactly one project, prepares the pinned capability closure, builds the application, and generates the runtime registry. It then calls the public `@creator-workspace/platform/deployment/preview` or `/production` API with explicit artifact paths and project/build identity.

The platform package owns only standalone Worker assembly, trusted artifact validation, and Wrangler operations. It has no workspace-root discovery, project-directory inference, or root-script execution. CLI entrypoints accept `--config <file>`; config paths are explicit and relative paths are resolved against the config file. Workflows call public package binaries, never files under `packages/platform/src` or `packages/platform/scripts`.

The platform CLI namespace is consistent:

- `platform:build:worker:preview`
- `platform:build:worker:production`
- `platform:validate:worker:artifact`
- `platform:deploy:worker:preview`
- `platform:deploy:worker:production`
- `platform:delete:worker:preview`

The package remains private and unpublished. Deployment requires this workspace checkout. Do not claim extracted projects can deploy independently until package distribution is approved. Application builds do not import platform runtime code.

Add capability IDs to `project.json` when needed. Client capabilities are consumed through their versioned package names, never relative imports into the workspace. The workspace builder may resolve a local package copy while building here; an extracted project uses the same package name/version from its package registry. Publish a capability package before relying on it from an independently extracted repository.

Capabilities live in `capabilities/<id>/`; their manifest declares client/server entry points, client package name/dependencies and other capability dependencies. Server services are injected by the platform runtime. Do not hand-edit a central project API registry or copy capability internals.

The workspace assembler builds workspace integration Preview from current PR source and Production from immutable release tags. Project deployment is separate and selects exactly one project per run. The standalone Worker is bundled from `src/project-worker.ts`; the workspace site Worker uses `src/project-site-worker.ts`. The workspace Worker is not a project runtime dependency.

Search matching branches and open PRs before starting. Preview and test the branch, then open one coherent PR to main. Never commit directly to main.

## Project security features

Project manifests default to Turnstile protection for project pages and project APIs. A project may explicitly opt out with `features.turnstile: false`. Login and anonymous login are independent opt-in features and default to false (`features.login` and `features.anonymous_login`). Supabase Data helpers default both auth modes to disabled; project code passes its manifest values into the helper. Shared capability APIs use the most restrictive Turnstile policy among their consuming projects. Turnstile proves only that a visitor passed a bot challenge, not their identity; sensitive operations still require real authentication and RLS. These feature settings remain in the extracted project manifest. Projects retain their own UI, auth-provider configuration and dependencies; the workspace gate is a hosting adapter, not a project runtime dependency.

## Project metadata

`projects/<id>/project.json` is the canonical project manifest. Its required `framework` value is exactly `react-vite` or `static-site`, matching the selected starter. `react-vite` requires Vite configuration, React entry/components, styles and TypeScript configuration. `static-site` requires `index.html`, `styles.css` and `app.js`. Both own `package.json`, `scripts/build.mjs` and `server/index.ts` and emit the same portable artifact contract.

`projects/index.json` is deliberately a small discovery registry containing only each project ID, title and current version. Do not duplicate framework, status, category or summary there; those belong in `project.json`. `releases/portfolio.json` is the Production deployment selection, pinning project ID, version and immutable tag. The build generates a separate public catalogue at `_site/portfolio/portfolio.json`; that generated output is not workspace source configuration.
