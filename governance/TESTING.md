# Testing boundaries

One shared job compares the validated base and head SHAs, classifies the changed paths, and publishes a scope artifact. Five independent jobs then run in parallel when selected: workspace, backend, browser, release and remote MCP. A final required job verifies that every selected job succeeded and that no selected job was silently skipped.

- **Workspace:** route normalization/collision tests, runtime API tests, runtime registry tests, workflow syntax, script syntax, project creation, isolated project builds and assembled Preview/Production build checks.
- **Backend:** static Supabase schema, policy and data-contract validation.
- **Browser:** Playwright UI and API tests. Unit suites are not rerun inside browser tests.
- **Release:** immutable release-tag creation, idempotency, multi-commit push handling and portfolio publication tests.
- **Remote MCP:** Worker type-check, authentication tests, dry-run build and generated-file cleanliness.

Markdown documentation does not need a separate scope category: documentation-only diffs select no application jobs. When documentation and code change together, code paths select their normal jobs. Unknown source, test, script, workflow or configuration paths select every validation job rather than silently skipping checks.

The scope artifact retains the validated base and head SHAs and is published once by the shared detection job. The downstream Production workflow verifies the artifact head against the triggering successful main-branch validation run before making release decisions.

Validation and deployment are separate decisions. Source changes and manual full validation never request a Production deployment. Only a change to `releases/portfolio.json` selects Production; release request files independently select immutable tag creation. The downstream workflow retains both flags and the validated base/head SHA hand-off.

The Preview artifact validator checks the compiled Worker, public portfolio and project manifests, normalized route uniqueness, public/private artifact boundaries and forbidden files. Home is a normal project at the root route; Preview validation no longer depends on the retired generated `creator/profile.json`.

Each project is built independently from its own package manifest and build script. The workspace runtime registry consumes compiled project server artifacts, not project source files. Backend checks are static; the synthetic two-user RLS and event-trigger SQL scripts remain manual Development database tests.
