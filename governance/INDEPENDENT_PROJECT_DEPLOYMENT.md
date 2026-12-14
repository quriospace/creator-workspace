# Independent Project Deployment

**Status:** Proposed deployment initiative  
**Scope:** Deployment ownership and lifecycle for projects in the current repository architecture. This proposal is independent of the package-first architecture.

## 1. Purpose

Prove that an existing project can be deployed and operated independently without first migrating it to the future package-first model.

The first pilot should use an existing project (Idea Garden is the candidate) and the current project build output. The repository may remain a monorepo, and the existing project registry, capability dependencies, build tooling, and release model remain in place unless the deployment pilot demonstrates a concrete blocker.

## 2. Current operating model

Today, the workspace assembles selected project artifacts and serves project APIs and static assets through one workspace Cloudflare Worker.

That remains the current operating model until independent project deployment is implemented, validated, and deliberately adopted. This proposal does not silently change the current Production or PR Preview workflows.

The workspace deployment may continue to serve as an integration surface after a project gains independent deployment, if that remains useful. It is not necessary to remove it as part of the first pilot.

## 3. Target topology

Each independently deployed project owns one stable Production Worker and stable Preview URLs for its pull-request branches.

For Idea Garden:

- **Production Worker:** `ideagarden.quriospace.workers.dev`
- **PR 1 Preview URL:** `pr1-ideagarden.quriospace.workers.dev`
- **PR 2 Preview URL:** `pr2-ideagarden.quriospace.workers.dev`

The pattern generalizes to other projects by using that project's stable Worker name.

### Important distinction

There is **one Production Worker per project**, not one newly named Worker per pull request.

Each PR/branch Preview is a stable preview identity/URL associated with that project's Worker. New commits to the same PR update its Preview at the same URL. Different PRs have different Preview URLs and must not overwrite one another. The implementation may use the provider's native Preview/version mechanism or an adapter-managed mapping, but it must preserve this public lifecycle and URL contract.

The workspace Worker remains the existing operating model while this target is being proven. This proposal does not require a package-first migration, a new package taxonomy, or six package-specific contracts.

## 4. Deployment lifecycle

### Pull-request Preview

1. An eligible PR requests or triggers a Preview through the agreed workflow.
2. The deployment system identifies the project and PR number.
3. It builds the project's current source using the existing project build boundary.
4. It deploys or updates that PR's stable Preview identity.
5. The PR receives the stable Preview URL and the immutable deployment/commit identity used for that deployment.
6. Subsequent commits update that same PR Preview URL without changing Production or another PR's Preview.
7. Closing the PR or deleting its branch triggers cleanup. If the provider does not automatically remove the Preview state, a reconciliation process removes stale Preview resources.

Preview isolation is required even when the provider implements Preview as a version or alias of the project's Worker rather than as a separately named Worker.

### Production

- Production deploys only from the protected production branch/release process.
- A project's Production deployment updates only that project's Worker.
- Production authorization and approvals remain centrally governed.
- Rollback targets a previously recorded immutable deployment artifact.
- A project's deployment must not change the workspace Worker or another project's Production Worker.

## 5. Security and resource boundaries

- PR-controlled code must not receive Production deployment credentials.
- Preview uses separate bindings, environment variables, secrets, and test resources from Production.
- Preview must not receive Production credentials or write access to Production data.
- Provider credentials and privileged resource operations remain in trusted CI/control-plane configuration.
- Project configuration may declare non-secret deployment intent, but it cannot grant itself permissions or credentials.
- Deployment records identify project, PR/branch, source commit, artifact/deployment identity, environment, and result.

## 6. First pilot and acceptance criteria

Use Idea Garden as the first candidate, subject to confirming its current build output and runtime requirements.

The pilot is complete only when all of the following are demonstrated:

- [ ] Idea Garden builds from its existing project boundary without requiring the workspace assembly step to produce its own deployable output.
- [ ] A Production deployment updates only the Idea Garden Production Worker.
- [ ] Two concurrent PRs have distinct, stable Preview URLs using the PR-number convention.
- [ ] New commits update the matching PR Preview URL rather than creating an unbounded set of public aliases.
- [ ] Preview and Production bindings/secrets/resources are isolated.
- [ ] PR Preview execution does not receive Production credentials.
- [ ] Closing a PR cleans up its Preview identity/resources, or reconciliation reliably removes stale previews.
- [ ] A failed deployment does not replace the last known-good Production deployment.
- [ ] Rollback to a recorded immutable deployment is demonstrated.
- [ ] The existing workspace Worker and its current workflows continue to operate until a deliberate migration decision is made.

The pilot should record any build, runtime, routing, asset, binding, or workflow changes required. Do not generalize those findings into a platform abstraction until a second real project demonstrates that the abstraction is needed.

## 7. Implementation sequence

1. Inspect the current project build outputs, Worker entry points, Wrangler configuration, workflow permissions, and Preview/Production environment bindings.
2. Define the smallest deployment contract needed by the Idea Garden pilot.
3. Implement project-specific Preview and Production deployment while retaining the existing workspace deployment.
4. Validate concurrent PR Preview isolation, stable URLs, cleanup, production safety, and rollback.
5. Document the proven lifecycle and identify which parts are reusable.
6. Only then decide how to extend the pattern to other projects or extract shared deployment tooling.

## 8. Explicit non-goals

- Package-first architecture adoption, npm registry/namespace decisions, or library extraction.
- Replacing the current project/capability model.
- Defining a universal deployment framework or provider adapter before the pilot proves the need.
- Creating one separately named Worker per PR.
- Replacing or removing the workspace Worker as part of the initial pilot.
- Migrating every project before the first project's lifecycle is proven.

## 9. Open implementation questions

These are validation items, not assumptions:

1. Can the selected Cloudflare Preview mechanism expose the required PR-number alias while keeping one stable Production Worker per project?
2. What exact workflow event and permission model should create, update, and clean up a PR Preview?
3. Which current project build outputs can be deployed directly, and what project-specific runtime or asset changes are necessary?
4. Which bindings and resources must be provisioned separately for Preview and Production?
5. What immutable deployment identity and rollback mechanism are available in the chosen Cloudflare workflow?
6. What should remain in the workspace integration deployment after the pilot succeeds?

Resolve these questions against the actual Cloudflare and GitHub implementation during the pilot. Do not assume Preview cleanup, alias behaviour, or credential isolation without testing them.

## 10. Findings from the current implementation

Repository inspection confirms the main separation points:

- The current Production workflow builds and deploys the `creator-workspace-kit` Worker.
- The current PR Preview workflow builds the general workspace artifact and runs `wrangler preview --name pr-<number>`; PR-close cleanup deletes that named Preview. This is not the target stable-alias model.
- The existing project build pipeline already emits project-specific runtime output under `_build/projects/<project-id>` and static assets under `_site/projects/<project-id>`. The independent Worker can be assembled from one selected project and its pinned server capabilities without changing the package model.
- Wrangler supports `wrangler versions upload --preview-alias <alias>`. Its version-upload output includes the alias URL, following the `<alias>-<worker-name>.<account-subdomain>.workers.dev` pattern. Uploading a version does not shift Production traffic. This supports the required stable URL contract: upload the Idea Garden version with alias `pr<number>` to obtain `pr<number>-ideagarden.quriospace.workers.dev`.
- Wrangler version upload also accepts a `--secrets-file`, so Preview-specific secret values can be attached to the uploaded Preview version rather than sharing Production credentials.
- Cloudflare's current Workers API SDK exposes version deletion through the Worker resource API. The pilot must verify the account token permissions and exact Worker lookup/cleanup behaviour before treating PR-close cleanup as complete.

### Idea Garden readiness

The current Idea Garden manifest has `status: "building"` and the project is not in the Production portfolio. An immutable `project/idea-garden/v0.2.0` tag does exist. The pilot can proceed with Preview implementation, but no Production deployment should be triggered until the project is explicitly approved as Production-ready.

These findings narrow the implementation work. They do not change the current workspace Worker or constitute a live Cloudflare deployment.
