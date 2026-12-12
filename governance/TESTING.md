# Testing boundaries

One shared job compares the validated base and head SHAs, classifies the changed paths, and publishes a scope artifact. Four independent validation jobs run in parallel when selected: workspace, backend, browser and release. A final required job verifies that every selected job succeeded and that no selected job was silently skipped.

- **Workspace:** route normalization/collision tests, runtime API tests, runtime registry tests, workflow syntax, script syntax, static Preview Wrangler configuration tests, project creation, isolated project builds and assembled Preview/Production build checks. It installs the pinned Preview-only MCP build dependencies and bundles the Preview Worker with the official Cloudflare Playwright MCP. This build does not initialize MCP or invoke browser tools.
- **Backend:** static Supabase schema, policy and data-contract validation.
- **Browser:** Playwright UI and API tests. Unit suites are not rerun inside browser tests.
- **Release:** validation of actual newly added PR release requests against their manifests and portfolio selection; rejection of modified/deleted/renamed existing requests; immutable tag creation, idempotency, multi-commit push handling and portfolio publication tests.

The separate deployed Preview smoke workflow initializes MCP over both Streamable HTTP and SSE, then calls `tools/list` and verifies the returned input schemas. Its Playwright smoke test checks the deployed application UI and project manifest. CI does not invoke MCP browser tools. The complete Browser Run session lifecycle—including same-session continuity and a fresh-session lifecycle—remains unverified.

Markdown documentation does not need a separate scope category: documentation-only diffs in the root documentation files, `governance/` and `docs/` select no application jobs. Markdown under project, capability, starter or other build-input paths follows its owning path's validation mapping. Unknown source, test, script or configuration paths select every validation job rather than silently skipping checks.

The scope artifact retains the validated base and head SHAs and is published once by the shared detection job. The downstream Production workflow verifies the artifact head against the triggering successful main-branch validation run before making release decisions.

Validation and deployment are separate decisions. Source changes and manual full validation never request a Production deployment. The detector selects Production for changes to `releases/portfolio.json`; runtime, Worker and schema paths under `platform/`, `src/` and `schemas/`; designated Production build scripts (`scripts/build-capabilities.mjs`, `scripts/build-project.mjs`, `scripts/prepare-project-sources.mjs`, `scripts/generate-runtime-registry.mjs`, `scripts/project-routes.mjs`, `scripts/build-worker-assets.sh`, `scripts/build-runtime.sh` and `scripts/build-site.sh`); and root build configuration (`package.json`, `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock`, `bun.lockb` and `wrangler.jsonc`). Release request files independently select immutable tag creation. The downstream workflow retains both flags and the validated base/head SHA hand-off.

A pull request may propose a release request and validate it, but cannot create release tags. The release validation job checks actual changed request files and rejects modifications, deletions and renames. The trusted Production workflow is triggered only by a successful `push` validation on `main`; the tag script repeats the append-only guard before creating any tag.

The Preview artifact validator checks the compiled Worker, public portfolio and project manifests, normalized route uniqueness, public/private artifact boundaries and forbidden files. Home is a normal project at the root route; Preview validation no longer depends on the retired generated `creator/profile.json`.

Each project is built independently from its own package manifest and build script. The workspace runtime registry consumes compiled project server artifacts, not project source files. Backend checks are static; the synthetic two-user RLS and event-trigger SQL scripts remain manual Development database tests.

## AI capability validation

The AI capability test suite covers request content type and JSON validation, task/level validation, bounded body/input/context, disabled and missing-binding behavior, configured model and prompt construction, generic provider failures, empty pipe-field normalization, repeated fenced code/output cleanup, preservation of distinct content, and requested-code preservation. The 512-token provider ceiling and 8,000-character response truncation are enforced by the handler; CI does not invoke inference. The deployed Preview smoke test verifies that the project-pinned AI capability is composed and its status route reports the configured binding as available without invoking inference. Preview inference is publicly reachable and has no authentication or request rate limiting; use only supervised, synthetic demonstrations.
