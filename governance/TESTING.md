# Testing boundaries

CI selects validation from the changed paths and the behaviour each suite protects. The scope detector compares the validated base and head SHAs, publishes those SHAs with the scope artifact, and fails safe to full validation when either SHA is unavailable or a non-documentation path is not classified. Markdown documentation and the explicitly named repository notice/license files are the only changes that skip tests.

The focused unit suites have direct triggers:

- Route normalization/collision tests run for route logic and route-validation callers.
- Runtime API composition tests run for platform runtime and Worker entrypoint behaviour.
- Runtime registry tests run for registry generation and project/capability artifact inputs.
- Playwright runs only browser specs; it does not rerun runtime or registry unit tests.
- Backend contract checks run for Supabase schema, data capability, project adapters and their validator.
- Release automation checks run for release requests and immutable tag automation.
- Remote Playwright MCP type-check, authentication tests and Worker dry-run run in a separate job when that service changes.

Project, capability, starter, platform and build-pipeline changes select the build checks they affect. Unknown tests, source paths and configuration files select full validation rather than silently skipping a suite. Workflow changes select full validation and workflow syntax checks.

Production deployment selection is deliberately separate from validation scope. A source change can require full validation without requesting a Production build or deployment. The Production selection flag is set only by a reviewed change to `releases/portfolio.json`; immutable release-tag creation is selected separately by new files under `releases/requests/`. The downstream workflow consumes the validated scope artifact and verifies its head SHA before making either decision.

Each project is copied to an isolated temporary directory and built using only its own package manifest and build script. CI also packs the Supabase data capability, installs that package tarball into an isolated Idea Garden copy, and verifies that the extracted project builds without relative imports into kit source. The workspace runtime registry consumes compiled project server artifacts, not project source files.

Runtime tests exercise platform/capability/project namespaces, opt-in activation, transitive services, missing/cyclic dependencies, route/method errors and project health. Playwright runs against a local Wrangler Worker and checks the real UI/API composition, including the compiled project API and enabled capability API.

Backend checks are static. The synthetic two-user RLS and event-trigger SQL scripts are manual Development database tests; CI does not connect to Supabase. Preview smoke tests exercise the PR merge's assembled runtime artifact. Production smoke tests use the deployed Worker URL when configured. Build or dry-run success is not proof of live Supabase behaviour.
