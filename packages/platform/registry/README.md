# Platform registry

Owns discovery and selector resolution for registered workspaces, ordinary packages and applications. Entity APIs use singular resolution for one selected entity and collection selection where a selector expands to multiple records.

- `workspaces.mjs`: workspace graph discovery, workspace resolution, contract validation, path safety and materialization planning.
- `applications.mjs`: application discovery and single-application resolution, including workspace ownership scoping.
- `packages.mjs`: npm package discovery, package-name and semantic-version checks, single-package resolution and exact package-set selection.

- `index.mjs`: the package's public exports, directly re-exported from each domain module.

Workspace declarations live in each workspace root under `creatorWorkspace` (`contractVersion: 1`). Application declarations live in app `package.json` files under `creatorWorkspaceApp` (`contractVersion: 2`). Each workspace retains its own application roots and package dependency graph. Every configured application-root path component is checked with `lstat` before directory enumeration; symlinked roots are rejected, including intermediate components.

Validation declarations are returned as raw package manifests. Platform validation parses the declarations and applies required, tag and all-selection rules. Workspace and application contract validation remains in registry discovery.

The registry exposes `discover...` APIs for collections, `resolve...` APIs for one entity and `select...` APIs for selected collections. `resolvePackage` returns exactly one ordinary package. `selectPackages` selects exactly the requested package when a selector is supplied. It does not execute package scripts, perform Git operations, clone repositories or install workspace dependencies.

Import APIs from `@creator-workspace/platform-registry`.

Distribution validation (`test:distribution`) checks package archive contents and installs dependency-free packed artifacts in isolated consumer directories. It is declared as an optional `distribution`-tagged validation check so routine workspace validation does not pay this packaging cost; run it with `cw validate packages --package @creator-workspace/platform-registry --tag distribution` or `cw validate workspaces --tag distribution`.
