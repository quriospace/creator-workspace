# Independent platform package experiment

## Purpose

Prove that an application can be built and deployed by an independently installable platform package without depending on the existing Creator Workspace project system, application catalogue, capability registry, build scripts, runtime, validation workflow, or governance.

This is an isolated experiment. It does not migrate or modify the existing Idea Garden application.

## Package boundary

The experiment consists of two packages:

- `packages/platform`: owns lifecycle orchestration, portable-artifact validation, deployment-provider invocation, and the command-line entry point.
- `packages/idea-garden`: a new application package with its own source, build script, lifecycle hooks, static artifact, Worker entry point, and Wrangler configuration.

The new Idea Garden package deliberately uses a small, self-contained structure. It is not required to reproduce the legacy `projects/idea-garden` layout or use its data model.

## Lifecycle ownership

The application owns its build command and application-specific hooks. The platform owns lifecycle ordering and the Cloudflare deployment operation.

The lifecycle is:

`validate → build → packageArtifact → deployPrepare → platform deploy → verify`

A build-only invocation stops after artifact inspection. A deploy invocation performs the same build and artifact inspection, invokes the application's provider configuration through the platform adapter, then calls the application's HTTP verification hook.

The application does not import the platform as a runtime dependency. The platform discovers its lifecycle entry point from the application's package metadata.

Application hooks execute in worker threads with a filtered environment. This keeps the platform's Cloudflare credentials out of the hook context and hook worker environment. This is environment separation, not a sandbox for untrusted code: package source is trusted repository code.

## GitHub's role

GitHub is an external orchestrator, not part of either package:

- Select the pull request's exact head commit.
- Check out that commit.
- Install the two package dependencies.
- Supply deployment credentials to the platform command.
- Invoke the platform CLI.
- Report the deployment URL and tested source commit on the PR.

The workflow does not implement application build steps, artifact handling, or Cloudflare deployment commands.

The temporary workflow is `.github/workflows/deploy-package-idea-garden.yml`. It listens for the exact PR comment `/deploy-package-idea-garden`, verifies that the PR is open, targets `main`, and comes from a branch in this repository, then checks out the PR head SHA rather than the default branch.

Because GitHub's `issue_comment` workflow definition is loaded from the default branch, the workflow-only commit is intentionally the first commit in this PR (`35b44d2f6db58ae7219fb618347244fdeec79f1d`). Cherry-pick that exact commit to `main` as a temporary workflow-enablement change without merging the package experiment. Once present on `main`, commenting the command on this PR will build and deploy the exact PR revision.

The workflow grants deployment credentials only to the platform invocation step. Dependency installation happens before credentials are exposed. The package is trusted code; the temporary workflow is not intended as a general untrusted-fork deployment service.

## Explicitly out of scope

- Changes to `projects/idea-garden` or any existing application.
- Changes to existing workflows, workspace scripts, tests, package manifests, registries, or release metadata.
- Changes to existing governance.
- Home catalogue registration.
- Shared runtime composition or central application routing.
- Preview/Production lifecycle, promotion, release management, or production infrastructure hardening.
- Migration of the existing kit to this architecture.

The experiment is successful when the temporary workflow checks out the PR head, invokes the independent platform package, deploys the new Idea Garden Worker, and the application's own verification hook confirms both the page and its health endpoint.
