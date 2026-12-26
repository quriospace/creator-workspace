# Platform registry

Discovers applications across the current and explicitly registered workspaces, validates application/package manifests, resolves application selectors across that combined registry, builds declared package dependency relationships and selects affected packages for validation. Workspace graph interpretation, source materialization, path safety and dependency preparation belong to `@creator-workspace/platform-workspaces`; the registry consumes its completed workspace discovery API.

Application declarations live in app `package.json` files under `creatorWorkspaceApp` (`contractVersion: 2`). Each workspace retains its own application roots and package dependency graph.

Import from `@creator-workspace/platform-registry`. The registry does not execute package scripts or platform operations.
