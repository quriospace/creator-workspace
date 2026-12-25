# Workspace model

## Vision

Creator Workspace is a platform that can be extended by multiple workspaces. A workspace is a workspace-level contributor to the platform, not an application and not a copy/staging area inside the Creator Workspace primary workspace.

The CLI's current working directory is the primary workspace. That workspace can register additional workspaces. The registry combines their application manifests into one deterministic application catalog so the same commands work regardless of which registered workspace owns an application.

The model is intentionally generic: Creator Workspace itself is not hardcoded as a special workspace. Any workspace can register any other compatible workspace.

## Discovery configuration

Use the root `package.json` and its `creatorWorkspace` property. The following shows the property value. The registry does not read a separate workspace configuration file.

```json
{
  "creatorWorkspace": {
    "contractVersion": 1,
    "workspaces": [".creator-workspace"]
  }
}
```

- `workspaces` is an optional array of relative workspace paths, resolved relative to the workspace declaring them.
- `applications.roots` is an optional array of safe relative directories containing direct application children.
- If `applications.roots` is omitted, the defaults are `packages/apps` and `apps`.
- The current workspace is always included; it does not list itself.
- Workspace references are traversed transitively. Canonical paths are visited once, so repeated references and cycles do not repeat discovery.
- Missing, invalid or symlinked workspace roots are errors rather than silently ignored.
- Application IDs must be unique across all participating workspaces. Duplicate IDs are rejected with both conflicting application locations.

## Expected behavior

A standalone workspace follows the same application layout as Creator Workspace:

```text
standalone-workspace/
├── package.json
├── .creator-workspace/       # pinned Creator Workspace checkout; ignored by Git
└── packages/
    └── apps/
        ├── app-one/
        └── app-two/
```

The standalone root registers `.creator-workspace` in its `creatorWorkspace.workspaces` array. Creator Workspace itself contributes its own `packages/apps` applications. No application source is copied into the Creator Workspace checkout.

| CLI working directory | Applications discovered |
| --- | --- |
| `creator-workspace` | its own `packages/apps` applications |
| `standalone-workspace` | its own apps plus `.creator-workspace/packages/apps` apps |

The relationship is directional: the standalone workspace registers Creator Workspace. Running from Creator Workspace does not discover the standalone workspace unless Creator Workspace also registers it.

The existing commands use the combined registry:

```sh
cw apps list
cw apps resolve --app app-one
cw apps resolve --app idea-garden
cw build --all
cw test --app identity-hub
cw deploy --app app-two --profile preview
```

An omitted `--app` keeps the existing single-discovered-app behavior. `--all` remains limited to build and test, but now means all applications in the combined registry.

## Resource ownership and extensibility

A workspace can own more than applications. It can also contain reusable provider-neutral capabilities, infrastructure providers and integrations using the existing package boundaries:

- `packages/apps/<app>`: application code and declarations.
- `packages/capabilities/<name>`: provider-neutral application services.
- `packages/providers/<name>`: infrastructure/host-service implementations.
- `packages/integrations/<name>`: cross-application adapters and clients.

These are normal packages, not special registry plugins. An application declares the provider/capability packages it consumes in its own `package.json` and application manifest. The package manager installs that application's dependency graph before operations. Deployment and migration providers continue to resolve relative to the owning application manifest; capabilities are imported through the application's installed package graph and composed by the existing runtime where applicable.

Registering a workspace does **not**:
- copy or stage its source into another workspace;
- merge workspace package locks or `node_modules`;
- install dependencies during build/deploy/migrate;
- automatically make packages from one workspace dependencies of applications in another;
- merge package-validation scopes or treat every package as a globally loadable plugin.

This keeps discovery separate from dependency installation and code loading. A workspace can contribute a provider or capability, but an app must declare and have that package installed through its own dependency graph.

## Registry and execution boundaries

The registry discovers and validates application manifests and returns each application with its owning workspace root. CLI selectors, default resolution and `--all` all use the same combined application catalog. Build, test, deployment, migrations and workflows receive the selected application's actual directory, so application-relative scripts, configs, artifacts and migration files remain rooted correctly.

Package validation remains scoped to the CLI's current workspace. Registering additional application workspaces does not silently expand platform package validation.

The platform CLI's own distribution/installability is a separate concern. Multi-workspace discovery does not publish private platform packages or make the CLI independently installable.

## Future direction

The workspace model is the foundation for a distributed Creator Workspace ecosystem. Future work may add explicit resource catalogs for providers, capabilities or other extension types if a real platform consumer needs registry-level discovery, compatibility checks or lifecycle management.

Until then, providers and capabilities remain ordinary declared packages. Do not build a generic plugin loader or move provider/capability dependency resolution into the application registry without a concrete contract and consumer.
