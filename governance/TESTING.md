# Testing boundaries

CI validates project/capability manifests, runtime composition, dependency discovery, independent project build commands, project generation, TypeScript/build artifacts and Playwright. Each project is copied to an isolated temporary directory and built using only its own package manifest and build script. CI also packs the Supabase data capability, installs that package tarball into an isolated Idea Garden copy, and verifies that the extracted project builds without relative imports into kit source. The workspace runtime registry consumes compiled project server artifacts, not project source files.

Runtime tests exercise platform/capability/project namespaces, opt-in activation, transitive services, missing/cyclic dependencies, route/method errors and project health. Playwright runs against a local Wrangler Worker and checks the real UI/API composition, including the compiled project API and enabled capability API.

Backend checks are static. The synthetic two-user RLS and event-trigger SQL scripts are manual Development database tests; CI does not connect to Supabase. Preview smoke tests exercise the PR merge's assembled runtime artifact. Production smoke tests use the deployed Worker URL when configured. Build or dry-run success is not proof of live Supabase behaviour.
