# Platform registry

Discovers applications across the current and explicitly registered workspaces, validates application/package manifests, resolves application selectors across that combined registry, builds declared package dependency relationships and selects affected packages for validation. Workspace references live in `creator-workspace.config.json`; each workspace retains its own application roots and package dependency graph.

Import from `@creator-workspace/platform-registry`. The registry does not execute package scripts or platform operations.
