# Creator Workspace Kit

Agent-first GitHub template for independent creator projects and reusable opt-in capabilities. Projects are self-contained applications: each owns its source, dependencies, tests, build command and optional server APIs. Capabilities are versioned packages and server modules that projects opt into. The platform composes their built artifacts into one deployable runtime.

Each project builds independently from its own directory and emits a `dist/` artifact containing static UI, its project manifest and an optional self-contained server module. The workspace assembler builds the selected project versions, combines only their artifacts with platform/capability runtime modules, and deploys one Cloudflare Worker with Static Assets. It does not compile project source or rely on projects staying in this repository.

Read AGENTS.md, governance/SESSION_PLAYBOOK.md and governance/PLATFORM_CONTRACT.md. Preview assembles every registered project built from the prospective PR merge commit. Production assembles portfolio-selected immutable project releases. Supabase is an optional versioned capability; the default starter has no provider SDK. Idea Garden demonstrates project-owned APIs, greeting-to-clock capability composition and optional Supabase data helpers.
