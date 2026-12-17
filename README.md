# Creator Workspace Kit

Agent-first GitHub template for independent creator projects and reusable opt-in capabilities. Projects are self-contained applications: each owns its source, dependencies, tests, build command and optional server APIs. Capabilities are versioned packages and server modules that projects opt into. The platform composes their built artifacts into one deployable runtime.

Each project builds independently and emits a portable `dist/` artifact. Preview and Production prepare their different project selections into generated `_src/`, then use the same build and site-assembly pipeline to produce `_build/` and `_site/`. The assembler consumes project artifacts only and deploys one Cloudflare Worker with Static Assets.

Home is an ordinary versioned project that owns `/`, selected or excluded through `releases/portfolio.json` and version-pinned like every other project. Every project API receives an explicit `buildType`; client builds receive `VITE_BUILD_TYPE`. Home's API currently returns hard-coded sample data in both modes and a catalogue generated from the selected project artifacts.

Read AGENTS.md, governance/SESSION_PLAYBOOK.md, governance/PLATFORM_CONTRACT.md and governance/GITHUB_WORKFLOW.md for the authoritative workflow procedures. PR validation is explicitly requested by commenting exactly `/validate-workspace` on an open PR; Preview deployment requires successful validation of that exact PR HEAD followed by `/deploy-preview`. Preview requests for the same PR are serialized and active deployments are not cancelled. Production deployment is a separate, manual **Deploy production** Actions dispatch from `main`, requiring explicit confirmation, successful **Main validation** for the exact current commit and the Production environment. No push, PR update or validation completion automatically deploys Preview or Production. When a PR closes, **Cleanup Preview** checks Cloudflare and removes its PR-specific Preview if it still exists; it can also be manually dispatched with a PR number, including for already-merged PRs. Separately, **Create release tags** creates eligible immutable tags after a merge into `main` only when validation of the exact merged PR HEAD succeeded; it can also be manually retried from the default branch with a merged PR number and safely no-ops when that PR has no new release requests. Tag creation is not a deployment. Production assembles portfolio-selected immutable releases. Preview uses Development Supabase values and separately provisioned Preview resources; never reuse Production resources. Every PR Preview includes the hosted Cloudflare Playwright MCP endpoint for ChatGPT at `/mcp`; it supplements rather than replaces the application Preview. Preview remains isolated from Production resources and does not modify the Production runtime.

## Repository boundaries

- `platform/` contains provider-neutral runtime contracts, composition and routing.
- `scripts/` contains build, source preparation, validation, project generation and release tooling.
- `starter/react-vite/` and `starter/static-site/` are implementation starters. The project generator adds the shared project manifest and required documentation.
- `projects/<id>/` contains independent, versioned applications; `capabilities/<id>/` contains opt-in reusable packages and server modules.
- Project-specific assets stay inside their project; there is no shared design-token layer until projects actually consume one.
- `projects/index.json` is the project discovery registry; `releases/portfolio.json` pins the Production selection. `schemas/`, `kit/` and `wrangler.jsonc` contain contracts and hosting configuration; `governance/` contains operating documentation.
- `tests/` and `supabase/` contain verification and backend resources. Browser verification uses local Playwright tooling and the always-present Preview browser MCP endpoint.


Showing demo to duggu - Readme.
