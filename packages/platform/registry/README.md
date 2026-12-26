# Platform registry

Interprets and validates registered workspace graphs, emits versioned source-materialization plans, discovers applications across the current and explicitly registered workspaces, validates application/package manifests, resolves application selectors across that combined registry, builds declared package dependency relationships and selects affected packages for validation. Workspace references live in the root `package.json` under `creatorWorkspace` (`contractVersion: 1`); application declarations live in app `package.json` files under `creatorWorkspaceApp` (`contractVersion: 2`). Each workspace retains its own application roots and package dependency graph.

Import from `@creator-workspace/platform-registry`. The registry does not execute package scripts or platform operations.
