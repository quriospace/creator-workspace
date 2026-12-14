# Independent application and capability packages

**Status:** Proposal

## Intent

Rework the current project and capability model so applications and reusable capabilities are independently owned, versioned, distributed, and consumed as standard packages.

The package boundary should be real: a project or capability can be developed, built, tested, versioned, and consumed without relying on undocumented workspace-relative paths or hidden source-tree conventions.

## Target model

### Applications

An application is an independently owned package with its own:

- Package identity and metadata.
- Source code, dependencies, and lockfile.
- Build and test commands.
- Public application interface and documented configuration.
- Version and distribution artifact.

An application can consume capabilities through declared package dependencies. It should not need to clone the workspace repository or import another package's source by relative path.

### Capabilities

A capability is a reusable package with:

- Its own package identity, owner, metadata, and semantic version.
- Explicit client and/or server entry points.
- Declared package dependencies and compatibility requirements.
- A documented public API and tests.
- A distributable artifact that consumers install through a package manager.

A capability may depend on other capabilities through package dependencies. Consumers depend on published package interfaces, not on the internal layout of the capability repository.

### Shared platform

The shared platform provides the contracts and tooling needed for packages to interoperate. It does not own application-specific or capability-specific functionality and is not a mandatory source repository that consumers must clone to build.

Use standard package metadata, semantic versioning, dependency resolution, lockfiles, and an npm-compatible distribution mechanism. Keep source history in Git and make each published package version traceable to its source commit and build artifact.

## Initial proof

Before choosing a broad migration design, validate the package model with exactly one existing application and one genuinely reusable capability.

The proof should establish that:

1. The application has a package boundary and can install its declared dependencies, build, and test from its own repository boundary.
2. The capability can be extracted as an independently versioned package with a documented public API, tests, and its own dependency metadata.
3. The application consumes the capability through its package name and declared version, not a workspace-relative source import.
4. The capability can be distributed through the selected npm-compatible registry and installed by the application as a normal dependency.
5. The application and capability can be versioned and changed independently without hidden coupling to the workspace source tree.
6. The package artifacts and lockfile make the exact dependency versions reproducible and traceable to source.

The application/capability pair is a validation of the model, not a commitment to migrate every existing project or capability immediately.

## Decisions to resolve through the proof

- Package naming and ownership conventions.
- Registry and publication permissions.
- Required package metadata and supported entry-point formats.
- Client/server package boundaries and runtime contracts.
- Compatibility policy for package versions and peer dependencies.
- Source-to-artifact provenance and publication workflow.
- Repository strategy for independently owned packages and optional monorepo development.
- Migration approach for existing projects and capabilities after the proof is evaluated.

The proof should expose which conventions are necessary and which would be premature to standardize.
