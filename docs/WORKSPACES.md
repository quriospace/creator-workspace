# Workspace model

## One layout for every workspace

A workspace is a repository-level contributor to Creator Workspace. Creator Workspace is not a special workspace: it is registered, checked out, installed and discovered using the same rules as every other workspace.

For a local development session and in GitHub Actions, participating repositories use a common parent directory:

```text
root/
└── workspaces/
    ├── creator-workspace/
    └── creator-workspace-kit/
```

The CLI is invoked from the owning application workspace. Its root `package.json` registers other workspaces by relative path. No source is copied into another repository, no lockfiles are combined and no `node_modules` directories are shared.

## Workspace declaration

The root `package.json` is the single source of truth for workspace discovery and remote checkout metadata. The platform registry interprets and validates this manifest and builds a versioned materialization plan; adapters do not traverse or reinterpret registrations:

```json
{
  "creatorWorkspace": {
    "contractVersion": 1,
    "workspaces": [
      {
        "path": "../creator-workspace",
        "repository": "quriospace/creator-workspace",
        "ref": "main"
      }
    ]
  }
}
```

Each entry has a path relative to the declaring workspace. Remote sources additionally declare a GitHub repository and either the `main` branch or a full 40-character commit SHA. Local-only registrations may remain strings or path-only objects. The GitHub adapter bootstraps the platform at the conventional `root/workspaces/creator-workspace` path, then asks `cw workspaces plan` for the validated graph. It checks out only plan entries marked for materialization, repeating planning after each checkout so transitive registrations are discovered by the platform. The platform then verifies the materialized graph and installs dependencies independently in each workspace with lifecycle scripts disabled.

The current workspace is always included and does not list itself. References are traversed transitively and canonical paths are visited once. Application roots default to `packages/apps` and `apps`. Application IDs must be unique across the graph.

## Workspace planning

`cw workspaces plan --json` emits the versioned, validated materialization plan for local or adapter use. Use `--boundary <directory>` when the workspace graph must remain within a shared parent directory. `cw workspaces prepare` verifies the fully materialized graph and applies the platform dependency-installation policy.

## Commands

Run commands from the workspace that owns the application:

```sh
npm run cw -- apps list
npm run cw -- build --all
npm run cw -- test --all
npm run cw -- deploy --app identity-hub --profile preview
```

`--all` build/test selection spans the registered graph. Explicit `--app` resolves applications in any registered workspace. Package validation remains scoped to the current workspace.

## Dependency ownership

Each workspace retains its own package manifest, lockfile and `node_modules`. Workspace registration does not install dependencies or expose packages across workspaces. An application declares and installs the provider/capability packages it consumes.

## GitHub Actions integration

The workspace graph determines which repositories are checked out for CLI discovery and execution; it does not define how GitHub authenticates or runs the command. Creator Workspace owns the reusable workflow and composite actions, while each standalone workspace owns its thin trigger workflow and GitHub Environments. GitHub loads workflow/action definitions directly, so no second Creator Workspace checkout is needed for orchestration scripts. The Creator Workspace workspace entry remains a runtime dependency for the CLI and platform packages. For job permissions, artifact handoff, trusted revisions and credential boundaries, see [GitHub command workflows](GITHUB_WORKFLOWS.md).
