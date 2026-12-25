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

The root `package.json` is the single source of truth for workspace discovery and remote checkout metadata:

```json
{
  "creatorWorkspace": {
    "contractVersion": 1,
    "workspaces": [
      {
        "path": "../creator-workspace",
        "repository": "quriospace/creator-workspace",
        "ref": "<full-40-character-commit-sha>"
      }
    ]
  }
}
```

Each entry has a path relative to the declaring workspace. Remote sources additionally declare a GitHub repository and a full commit SHA. Local-only registrations may remain strings or path-only objects. The workflow checks out every pinned remote workspace into its declared path under the common `root/workspaces` directory and installs dependencies independently in each workspace.

The current workspace is always included and does not list itself. References are traversed transitively and canonical paths are visited once. Application roots default to `packages/apps` and `apps`. Application IDs must be unique across the graph.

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

## Workflow reuse

The platform provides one reusable GitHub Actions workflow. The platform's own trigger workflow and standalone workspace trigger workflows both call it. The reusable workflow resolves the exact source revision, checks out the caller and every declared workspace under `root/workspaces`, installs each dependency graph independently, and runs the same CLI preparation, execution, diagnostics and reporting flow from the caller workspace.

No caller-specific platform flag or alternate platform checkout mode is required. Remote workspace locations and pins come from the caller's root `package.json`.
