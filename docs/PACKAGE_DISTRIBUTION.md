# Package distribution and extraction

Independent extraction is a design constraint for reusable packages, even while the repository remains a monorepo.

## Package requirements

Every reusable library under `packages/capabilities`, `packages/integrations`, `packages/platform`, `packages/providers` and `packages/runtime` must meet the following requirements. The `@creator-workspace/platform-cli` executable is the exception: it exposes the `cw` binary, not a reusable package-root API, and is checked for executable packaging separately.

- A `package.json` with a unique package name and semantic version.
- A deliberate root export targeting `src/index.mjs`.
- An explicit `./package.json` export for manifest metadata consumers.
- A `README.md` describing responsibility, public entry points and ownership boundaries.
- `src/index.mjs` as its deliberate public API barrel.
- Package-owned tests under `tests/`.
- Declared runtime and development dependencies; no undeclared reliance on the monorepo root.
- Explicit additional subpaths only for real consumers, such as Worker-specific entry points.

Applications are not libraries and retain application-owned Worker, browser, build, migration and deployment structure.

## Dependency rules

Internal dependencies use package names and semantic version ranges. Do not use repository-relative `file:` dependency paths. npm workspaces link matching package names/versions in the monorepo, while normal semver dependencies remain suitable for a future registry consumer.

Provider dependencies are installed by the package manager before platform operations. Deployment, migration, validation and runtime code must not run `npm install` to repair or bootstrap their own dependency graph.

Do not add application `postinstall` scripts that traverse repository directories. Do not add a generic utilities package or a plugin framework to facilitate extraction.

## Validation

The package distribution contract test runs as part of the platform registry package tests. It verifies:

- Every reusable package has a root entry point and README.
- Every declared export target exists.
- Public package-root imports resolve.
- Capability and provider metadata are classified consistently.
- Internal dependencies use package names and semver, not `file:` paths.
- No TypeScript declaration surface is accidentally introduced.
- Packages can be packed with `npm pack --dry-run`; the JSON parser accepts array, direct-object and npm 12 single-package keyed-object output shapes.
- Dependency-free leaf packages can be packed, installed offline into a clean consumer fixture and imported by package root.

Packages with internal dependencies are checked for a complete semver dependency graph and workspace-root imports. Their extraction fixture must include the compatible dependency group or published dependencies.

## Extraction model

A package with no internal package dependencies can be extracted on its own. A package with internal dependencies is extracted together with the compatible dependency group, or after those dependencies have been published and made available from a registry. Do not rewrite imports to repository-relative paths as part of extraction.

Packages remain private until publication is explicitly enabled. Publishing one or more packages, selecting a registry, adding release automation and managing package-level changelogs are later release decisions, not prerequisites for maintaining extraction-ready package boundaries.

## Compatibility

The npm package version follows semantic versioning. Capability, provider, identity and runtime contract-version metadata identifies the interface generation and is not interchangeable with the npm package version. See [package versioning](../governance/VERSIONING.md).

## Lockfile note

The root `package-lock.json` is committed. GitHub Actions uses `npm ci` to install the exact declared workspace dependency graph and fail if package manifests and the lockfile drift.
