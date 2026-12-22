# Package versioning and compatibility

Every reusable package declares its own semantic version in `package.json`. The package version and the interface contract version are separate concepts.

## Semantic version rules

- **Patch:** backward-compatible fixes with no public API or contract change.
- **Minor:** backward-compatible public API additions or optional contract fields/capabilities.
- **Major:** breaking public API changes, removed/renamed exports, changed required behavior or incompatible contract changes.

Public exports are deliberate. Implementation files are private unless a documented consumer requires an explicit package subpath. A package's README documents its responsibility and supported entry points.

## Interface compatibility

- `platform-contracts` owns the stable application/provider and operation interfaces. Its exported contract version changes when the corresponding interface generation changes incompatibly.
- Capability metadata `creatorWorkspaceCapability.contractVersion` versions the capability contract independently of the npm package version.
- Provider metadata `creatorWorkspaceProvider.contractVersion` versions the platform provider contract. Runtime provider metadata may declare its own `runtime.contractVersion`.
- The identity integration library uses `creatorWorkspaceIdentity.contractVersion`; it is not a runtime capability.
- Runtime composition remains separate from platform operation contracts.

A provider must implement the contract version and methods required by the consuming platform/capability interface. A breaking interface generation requires coordinated major package versions or an explicitly supported compatibility adapter; do not silently reinterpret an existing contract version.

## Monorepo and extraction

The repository uses npm workspaces. Internal package dependencies are declared by package name and semantic version range, not repository-relative `file:` paths. npm links matching workspace packages during repository installation.

Reusable packages remain `private` until independent publication is intentionally enabled. `npm pack` and package distribution checks validate packability before publication. Extract a package with its internal dependency group, or publish compatible dependencies first; do not rely on the original repository directory layout.

Do not require a changelog for packages that are not independently released. Add a package-level `CHANGELOG.md` when that package begins independent versioning/release management.

## Publication model

When publication is approved, publish the dependency graph in dependency order, preserve semver compatibility, and replace workspace linking with normal registry resolution for consumers. Publication credentials, registry configuration and release automation are intentionally deferred until a real publication target is selected.
