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
        "ref": "main"
      }
    ]
  }
}
```

Each entry has a path relative to the declaring workspace. Remote sources additionally declare a GitHub repository and either the `main` branch or a full 40-character commit SHA. Local-only registrations may remain strings or path-only objects. The workflow checks out every public remote workspace at its declared branch or commit into its declared path under the common `root/workspaces` directory and installs dependencies independently in each workspace with lifecycle scripts disabled.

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

## Workflow reuse and credential boundaries

The platform provides one reusable GitHub Actions workflow and versioned composite actions. The platform's own trigger workflow and standalone workspace trigger workflows call the reusable workflow. GitHub loads the reusable workflow and composite actions directly; the runner does not need a second checkout of Creator Workspace just to obtain orchestration scripts.

The runner still checks out the caller and every declared workspace under `root/workspaces`. The Creator Workspace checkout is the platform dependency containing the CLI and packages, not a duplicate orchestration checkout. All remote source revisions come from the caller's root `package.json`. The Creator Workspace dependency uses `main` so standalone workspaces follow current platform code; other registered workspaces may use a branch or full commit SHA.

The caller repository owns the workflow run, selected GitHub Environment, environment approvals, deployment credentials and the generated `GITHUB_TOKEN`. The reusable workflow runs inside that caller context.

- The resolver job has `contents: read` and `pull-requests: read` for PR metadata and source checkout.
- The execution job has `permissions: {}`. Its `github.token` has no repository permissions; preparation, diagnostics and PR-controlled command execution run only here.
- The publisher job has `issues: write` and `pull-requests: read` for PR metadata recheck and comment creation.
- The caller source is checked out with `persist-credentials: false` and transferred without `.git` as an artifact.
- The public workspace checkout action clones without credentials. Dependency installation runs with lifecycle scripts disabled.
- Deployment credentials are exposed only to the command execution step, after the selected GitHub Environment's protection rules have been satisfied.

When the repositories become private, the reusable workflow/action source repository must explicitly allow the caller repository under Actions access settings. Private cross-repository workspace checkout will also need a dedicated read credential (preferably a short-lived GitHub App installation token); that credential must remain confined to the trusted checkout action and must never be passed to the CLI.

No PR code is treated as trusted or sandboxed. Environment approval is the credential-release boundary, not a code-trust gate.
