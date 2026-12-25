# Workspace model

## Vision

Creator Workspace is a platform that can be extended by multiple repositories. A workspace is a repository-level contributor to the platform, not an application and not a copy/staging area inside the Creator Workspace monorepo.

The CLI's current working directory is the primary workspace. That workspace can register additional workspaces. The registry combines their application manifests into one deterministic application catalog so the same commands work regardless of which registered repository owns an application.

The model is intentionally generic: Creator Workspace itself is not hardcoded as a special workspace. Any repository can register any other compatible workspace.

## Discovery configuration

Use the existing root `creator-workspace.config.json` file:

```json
{
  "workspaces": [
    "../creator-workspace"
  ],
  "applications": {
    "roots": ["apps"]
  }
}
```

- `workspaces` is an optional array of relative repository paths, resolved relative to the workspace declaring them.
- `applications.roots` is an optional array of safe relative directories containing direct application children.
- If `applications.roots` is omitted, the defaults are `packages/apps` and `apps`.
- The current workspace is always included; it does not list itself.
- Workspace references are traversed transitively. Canonical paths are visited once, so repeated references and cycles do not repeat discovery.
- Missing, invalid or symlinked workspace roots are errors rather than silently ignored.
- Application IDs must be unique across all participating workspaces. Duplicate IDs are rejected with both conflicting application locations.

## Expected behavior

Given an independent repository:

```text
independent-repo/
├── creator-workspace.config.json
└── apps/
    ├── app-one/
    └── app-two/
```

and a reference to `../creator-workspace`, which contains `packages/apps/idea-garden` and `packages/apps/identity-hub`:

| CLI working directory | Applications discovered |
| --- | --- |
| `creator-workspace` | `idea-garden`, `identity-hub` |
| `independent-repo` | `app-one`, `app-two`, `idea-garden`, `identity-hub` |

The relationship is directional: the independent repository registers Creator Workspace. Running from Creator Workspace does not discover the independent repository unless Creator Workspace also registers it.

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
- copy or stage its source into another repository;
- merge repository package locks or `node_modules`;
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
