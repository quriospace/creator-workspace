# Package-based application deployment

## Purpose

Define the package-based flow for building and deploying independently structured applications through the platform package.

The first application using this flow is Idea Garden. It is a standalone application package with its own source, build command, lifecycle hooks, deployable artifact, Worker entry point, and provider configuration.

## Package responsibilities

The flow consists of two independently structured packages:

- `packages/platform`: owns lifecycle orchestration, portable-artifact inspection, deployment-provider invocation, and the command-line entry point.
- `packages/idea-garden`: owns application source, dependencies, build command, lifecycle hooks, static artifact, Worker entry point, and Wrangler configuration.

The application does not import the platform as a runtime dependency. The platform discovers the application's lifecycle entry point from its package metadata.

## Lifecycle

The application owns its build command and application-specific hooks. The platform owns lifecycle ordering and the Cloudflare deployment operation.

The lifecycle is:

`validate → build → packageArtifact → deployPrepare → platform deploy → verify`

A build-only invocation stops after artifact inspection. A deploy invocation performs the same build and inspection, invokes the application's provider configuration through the platform adapter, then calls the application's HTTP verification hook.

Application hooks execute in worker threads with a filtered environment. This keeps the platform's Cloudflare credentials out of the hook context and hook worker environment. This is environment separation, not a sandbox for untrusted code: package source is trusted repository code.

## GitHub orchestration

GitHub coordinates the package invocation without owning application build or deployment logic:

- Select the pull request's exact head commit.
- Check out that commit.
- Install the platform and application package dependencies.
- Supply deployment credentials to the platform command.
- Invoke the platform CLI.
- Report the deployment URL and tested source commit on the PR.

The workflow is `.github/workflows/deploy-app-preview.yml` and its display name is **Deploy app preview**. It listens for the exact PR comment `/deploy-app-preview`, verifies that the PR is open, targets `main`, and comes from a branch in this repository, then checks out the PR head SHA rather than the default branch.

GitHub loads `issue_comment` workflow definitions from the default branch. To enable this workflow before merging the package changes, cherry-pick these two workflow-only commits to `main`, in order:\n\n1. Add `.github/workflows/deploy-app-preview.yml`: `cb557c3b91cd79b1abd7b7e9c5922f99fb1e53d0`.\n2. Remove the superseded `.github/workflows/deploy-package-idea-garden.yml`: `3ab3369453f56cad3ad864477d860338b3ceaaee`.
3. Enable PR comment reporting and platform lifecycle tests: `6c4a026fe4a2ace449a09dc4526f1636e64ac084`.\n\nThese changes only enable and update the comment-triggered workflow; they do not merge the package implementation. Once both are on `main`, commenting `/deploy-app-preview` on this PR deploys the exact current PR revision.

The workflow grants deployment credentials only to the platform invocation step. Dependency installation happens before credentials are exposed. The workflow is restricted to authorized collaborators and same-repository PR branches; package source is trusted repository code.

Required repository configuration:

- Secret: `CLOUDFLARE_API_TOKEN`
- Variable: `CLOUDFLARE_ACCOUNT_ID`

## Current scope

This implementation provides:

- Independent npm-compatible platform and application packages.
- Application-owned build and lifecycle hooks.
- Platform-owned lifecycle orchestration and artifact inspection.
- Cloudflare Worker deployment through the platform provider.
- Application-owned live HTTP verification.
- GitHub orchestration against an exact pull request commit.

The following are not part of this implementation:

- Home catalogue registration.
- Shared runtime composition or central application routing.
- Preview/Production promotion or release management.
- Changes to existing application packages, workflows, workspace scripts, registries, or governance.
