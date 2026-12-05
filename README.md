# Creator Workspace Kit

Agent-first GitHub template for independent creator projects and reusable opt-in capabilities. Projects are self-contained applications: each owns its source, dependencies, tests, build command and optional server APIs. Capabilities are versioned packages and server modules that projects opt into. The platform composes their built artifacts into one deployable runtime.

Each project builds independently and emits a portable `dist/` artifact. Preview and Production prepare their different project selections into generated `_src/`, then use the same build and site-assembly pipeline to produce `_build/` and `_site/`. The assembler consumes project artifacts only and deploys one Cloudflare Worker with Static Assets.

Home is an ordinary versioned project at `/home`, selected through `portfolio/portfolio.json`. The runtime redirects `/` to `/home`. Every project API receives an explicit `buildType`; client builds receive `VITE_BUILD_TYPE`. Home's API currently returns hard-coded sample data in both modes and a catalogue generated from the selected project artifacts.

Read AGENTS.md, governance/SESSION_PLAYBOOK.md and governance/PLATFORM_CONTRACT.md. Preview assembles every registered project from the prospective PR merge commit. Production assembles portfolio-selected immutable releases. Supabase is an optional versioned capability; Development and Production use separate Supabase accounts.
