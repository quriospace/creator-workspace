# Creator Workspace Kit

Agent-first GitHub template for independent creator projects and reusable opt-in capabilities. Projects are self-contained applications: each owns its source, dependencies, tests, build command and optional server APIs. Capabilities are versioned packages and server modules that projects opt into. The platform builds and deploys one selected project Worker at a time, with only that project's pinned capability closure.

Each project builds independently and emits a portable `dist/` artifact. Preview and Production prepare their different project selections into generated `_src/`, then use the same build and site-assembly pipeline to produce `_build/` and `_site/`. The workspace integration build remains available for validation; project Preview and Production deployment use separate one-project Worker artifacts.

Home is an ordinary versioned project that owns `/`, selected or excluded through `releases/portfolio.json` and version-pinned like every other project. Every project API receives an explicit `buildType`; client builds receive `VITE_BUILD_TYPE`. Home's API currently returns hard-coded sample data in both modes and a catalogue generated from the selected project artifacts.

Read AGENTS.md, governance/SESSION_PLAYBOOK.md, governance/PLATFORM_CONTRACT.md and governance/PREVIEW_ENVIRONMENT.md. Project Preview is an explicit pre-merge operation: comment `/preview <project-id>` on an open PR to build and deploy exactly that project. Production is a separate `Deploy one project to Production` workflow dispatch from `main`; select one portfolio project and confirm deployment after successful validation. After all required validation jobs succeed on a main-branch push, the Validate workspace workflow creates eligible immutable release tags in its dedicated tag job; tag creation is not a deployment. Production builds the selected project's immutable release. Preview uses Development Supabase values and separately provisioned Preview resources; never reuse Production resources. The project Preview Worker does not expose the legacy workspace Preview MCP endpoint; browser verification uses local Playwright. Preview remains isolated from Production resources and does not modify the Production runtime.

## Repository boundaries

- `platform/` contains provider-neutral runtime contracts, composition and routing.
- `scripts/` contains build, source preparation, validation, project generation and release tooling.
- `starter/react-vite/` and `starter/static-site/` are implementation starters. The project generator adds the shared project manifest and required documentation.
- `projects/<id>/` contains independent, versioned applications; `capabilities/<id>/` contains opt-in reusable packages and server modules.
- Project-specific assets and Worker configuration stay inside their project. Each project owns `wrangler.jsonc` and `wrangler.preview.jsonc`; the workspace root configs remain for workspace integration tooling. There is no shared design-token layer until projects actually consume one.
- `projects/index.json` is the project discovery registry; `releases/portfolio.json` pins the Production selection. `schemas/`, `kit/` and `wrangler.jsonc` contain contracts and hosting configuration; `governance/` contains operating documentation.
- `tests/` and `supabase/` contain verification and backend resources. Browser verification uses local Playwright tooling; the legacy workspace Preview MCP endpoint is not deployed.
