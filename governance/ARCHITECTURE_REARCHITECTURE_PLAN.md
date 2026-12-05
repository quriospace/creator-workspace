# Re-architecture plan: composable projects and capabilities

This is the implementation checklist for the dedicated architecture PR. Keep the PR description synchronized with this file.

## Repository audit: existing functionality to preserve and map

- [x] Workspace/project catalogue, project schemas, metadata, status/version validation.
- [x] Project scaffolding, React/Vite and static starters, README/progress/changelog/browser-verification files and assets.
- [x] Idea Garden UI, Supabase anonymous demo, Turnstile, data helpers, styling and isolation tests.
- [x] Shared Supabase schema/RLS/migrations, app-scoped records and Development/Production separation; preserve applied migration history.
- [x] Shared workspace resources, design tokens, creator preferences/profile defaults, content/images and public portfolio shell.
- [x] Portfolio/release model: immutable project tags, append-only release requests, versioning, release automation and reviewed production selection.
- [x] Preview builds all registered projects; Production builds only portfolio-selected immutable releases.
- [x] One Cloudflare workspace deployment, GitHub Actions validation, authorized /preview, isolated PR Previews, synthetic data, production environment boundary, smoke tests and cleanup.
- [x] Validation scope, workspace/backend validators, project-generation fixture, TypeScript/build checks, Playwright, release checks and remote Playwright MCP deployment.
- [x] Remote Playwright MCP remains a separate optional developer-tool Worker.
- [x] Creator workflow/governance and managed-vs-creator-owned paths.

## Architecture and ownership

- [x] Separate platform, capabilities, projects and hosting adapter.
- [x] Keep provider-specific Cloudflare code at the hosting boundary.
- [x] Implement platform, capability and project API namespaces.
- [x] Give projects and capabilities typed API request/context/route contracts.
- [x] Define capability manifests, versions, dependencies and client/server entry conventions.
- [x] Define project manifests with optional capabilities and project-owned server entry points.
- [x] Resolve transitive capability dependencies and reject missing/cyclic dependencies.
- [x] Generate runtime composition from manifests without hand-editing a central registry.
- [x] Keep capabilities opt-in and keep projects free of unselected capability dependencies.
- [x] Preserve Supabase as optional; project owns its client; keep Auth/RLS and app isolation.
- [x] Keep remote Playwright MCP outside the application capability registry.

## Independent project build and extraction boundary

- [x] Give each project its own package manifest, dependencies, typecheck and build command.
- [x] Make project build produce a portable dist artifact with UI, project manifest and optional self-contained server module.
- [x] Ensure project server code uses a project-owned structural contract, not relative imports into platform source.
- [x] Make workspace Preview/Production builders invoke project build commands in isolated temporary directories.
- [x] Make runtime assembly consume compiled project artifacts only; never compile or import project source.
- [x] Keep project package imports stable when the project moves to a separate repository.
- [x] Prove independent project build and artifact assembly with CI and browser tests.
- [x] Verify capability package publication/install contract for projects outside the kit repository.

## Runtime, Preview and Production

- [x] Implement common API dispatcher and Cloudflare adapter; API first, static asset fallback.
- [x] Generate runtime registry from compiled project artifacts and capability manifests.
- [x] Keep server modules private; publish only project UI and metadata as static assets.
- [x] Bundle one runtime for Preview and Production; no Worker per project/capability.
- [x] Preserve immutable production project selection and existing release sequencing.
- [x] Preserve Preview authorization, stale-revision checks, isolated naming, cleanup and trusted deployment configuration.
- [x] Verify local Wrangler serves compiled project and capability APIs from the assembled artifact.
- [ ] Verify hosted Preview uses the PR merge artifact and smoke tests project/capability APIs.
- [x] Verify Production build against existing immutable release tags and new release artifact format.

## Regression coverage and completion

- [x] Add transitive greeting -> clock capability composition and Idea Garden project-owned API.
- [x] Add unit tests for runtime namespaces, opt-in activation, missing/cyclic dependencies and route errors.
- [x] Add/verify artifact-level tests for no project source imports and no public server.js.
- [x] Pass full workspace, backend, project-generation, typecheck, build, Playwright, release and workflow validation.
- [x] Reconcile all docs, schemas, starter, agent guidance and kit manifest with the portable artifact architecture.
- [x] Explicitly document any hosted Preview check that cannot run until after merge.

## Acceptance criteria

A project can be copied to a separate repository and built with its own command and declared dependencies, without changing its source/build design. The workspace assembler accepts its build artifact and composes it with selected projects, capabilities and platform runtime. Projects never import other projects or private capability source. Existing portfolio, release, Supabase, Idea Garden, creator profile, Preview/Production, validation and remote Playwright MCP behaviour remains intact.

## Scope boundaries

- No AI provider/model implementation; adapt the separate AI PR after this architecture is complete.
- No separate Worker/deployment per project or capability.
- No multi-creator or multi-owner complexity.
- No direct commits to main; use this branch and a small number of coherent commits.
- Do not merge without explicit approval.

## Hosted Preview bootstrap limitation

GitHub loads the issue_comment Preview workflow from the current default branch. The first hosted Preview of this architecture cannot be verified until this workflow change is merged. CI must exercise the same artifact/runtime contract locally before merge.


## Operational follow-through

The independent-project CI test packs `@creator-workspace/supabase-data`, installs that package tarball into an isolated copy of Idea Garden, and builds the project there. The package is publishable and its package contract is tested; it has not been published to the public npm registry. Publish version `1.0.0` before an extracted project installs it from the registry. This is a package-release action, not a required project-source or framework redesign.
