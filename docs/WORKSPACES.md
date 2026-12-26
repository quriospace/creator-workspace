# Workspace model

## One layout for every workspace

A workspace is a repository-level contributor to Creator Workspace. Creator Workspace is not a special workspace: it is registered, checked out, installed and discovered using the same rules as every other workspace.

For local development and GitHub Actions, participating repositories use a common parent directory:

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
        "ref": "main"
      }
    ]
  }
}
```

Each entry has a path relative to the declaring workspace. Remote sources additionally declare a GitHub repository and either the `main` branch or a full 40-character commit SHA. Local-only registrations may remain strings or path-only objects.

## Platform ownership

Workspace discovery is owned by `@creator-workspace/platform-registry`. It reads and validates registrations, traverses the graph, detects conflicting source registrations, checks path boundaries and symlink components, and produces the materialization plan. The `@creator-workspace/platform-workspaces` capability consumes that plan and owns:

1. Safely creating missing parent directories one segment at a time.
2. Cloning remote workspaces, fetching pinned commits and verifying the resulting revision.
3. Re-discovering the graph after each materialization until transitive registrations are complete.
4. Verifying the completed graph and installing each workspace's dependencies independently with lifecycle scripts disabled.

Run the complete lifecycle with one command:

```sh
cw workspaces prepare
```

The command uses the normal Git CLI and inherited process environment. Locally, Git uses the user's ordinary configuration and credential helpers. In the GitHub execution job, registered repositories are cloned anonymously because that job has no GitHub repository permissions or checkout token. Private repository credentials are deliberately not passed into PR-controlled execution.

The GitHub preparation action has one bootstrap responsibility: obtain Creator Workspace itself so its CLI can start. After bootstrap, the platform owns all registered workspace cloning and preparation. There is no public planning command or adapter-side checkout loop.

## Workspace graph

The current workspace is always included and does not list itself. References are relative to the declaring workspace, traversed transitively and deduplicated by canonical path. Cycles do not cause repeated discovery. Application roots default to `packages/apps` and `apps`. Application IDs must be unique across the graph.

When running under GitHub Actions, the preparation adapter supplies `CW_WORKSPACES_BOUNDARY` so every registered workspace remains under the shared `root/workspaces` directory. Local invocations can use the same boundary variable when desired.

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

Each workspace retains its own package manifest, lockfile and `node_modules`. Workspace registration does not install dependencies into another workspace or expose packages across workspaces. An application declares and installs the provider/capability packages it consumes.

## GitHub Actions integration

The workspace graph determines which repositories are checked out for CLI discovery and execution; it does not define GitHub authorization. Creator Workspace owns the reusable command workflows and composite actions, while each standalone workspace owns its thin trigger workflow, GitHub Environments and any caller-side PR report publisher job. GitHub loads workflow/action definitions directly, so no second Creator Workspace checkout is needed for orchestration scripts.

The execution job has `permissions: {}`. Registered remote repositories must therefore be publicly cloneable in this workflow. Keep private checkout credentials in trusted jobs and out of PR-controlled execution. For job permissions, artifact handoff, trusted revisions and credential boundaries, see [GitHub command workflows](GITHUB_WORKFLOWS.md).
