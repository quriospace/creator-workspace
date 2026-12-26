# Platform registry

Owns platform discovery and indexing. It discovers registered workspaces and their transitive graph, validates workspace source/path declarations, discovers applications and package manifests, resolves application selectors, builds declared package dependency relationships and selects validation targets. Discovery describes the workspace graph; it does not clone repositories, create directories or install dependencies.

Application declarations live in app `package.json` files under `creatorWorkspaceApp` (`contractVersion: 2`). Workspace declarations live in each workspace root under `creatorWorkspace` (`contractVersion: 1`). Each workspace retains its own application roots and package dependency graph. Every configured application-root path component is checked with `lstat` before directory enumeration; symlinked roots are rejected, including intermediate components. Package validation remains scoped to the current workspace; registration does not merge package-validation or dependency-installation boundaries.

Import discovery APIs from `@creator-workspace/platform-registry`. The registry does not execute package scripts, perform Git operations or prepare workspace dependencies.
