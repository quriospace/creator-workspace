# Platform registry

Owns discovery and selector resolution for registered workspaces, ordinary packages and applications. Entity APIs use singular resolution for one selected entity and collection selection where a selector expands to multiple records.

- `workspaces.mjs`: workspace graph discovery, workspace resolution, contract validation, path safety and materialization planning.
- `applications.mjs`: application discovery and single-application resolution, including workspace ownership scoping.
- `packages.mjs`: npm package discovery, single-package resolution and package-set selection; dependent expansion is explicit opt-in.
- `validation.mjs`: parsing validation declarations from package manifests and selecting required/tagged checks.
- `index.mjs`: the package's public exports, directly re-exported from each domain module.

Workspace declarations live in each workspace root under `creatorWorkspace` (`contractVersion: 1`). Application declarations live in app `package.json` files under `creatorWorkspaceApp` (`contractVersion: 2`). Each workspace retains its own application roots and package dependency graph. Every configured application-root path component is checked with `lstat` before directory enumeration; symlinked roots are rejected, including intermediate components.

Validation declarations are optional flat `creatorWorkspaceValidation.checks` arrays. Each check references a script in the same manifest and contains a boolean `required`; optional checks may include tags. Registry discovery parses declarations once. `selectValidationChecks` applies the required, tag and all-selection rules. Package, application and workspace contract validation remains in platform orchestration, not in the registry.

The registry exposes `discover...` APIs for collections, `resolve...` APIs for one entity and `select...` APIs for selected collections. `resolvePackage` returns exactly one ordinary package. `selectPackages` selects only the requested package by default; set `includeDependents: true` to include transitive dependents. It does not execute package scripts, perform Git operations, clone repositories or install workspace dependencies.

Import APIs from `@creator-workspace/platform-registry`.
