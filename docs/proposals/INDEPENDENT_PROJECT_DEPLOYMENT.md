# Independent Project Deployment

**Status:** Implementation direction  
**Scope:** Independent deployment ownership and lifecycle for every registered project in the current repository architecture.

## 1. Purpose

Deploy each registered project as an independently addressable Cloudflare Worker without changing the existing project/capability model or making the workspace Worker a runtime dependency.

Preview deployment covers every project registered in projects/index.json. Production deployment covers every project selected by releases/portfolio.json. The existing project registry, capability dependencies, immutable release tags, and project build boundaries remain the source of truth.

## 2. Current operating model

Today, the workspace assembles selected project artifacts and serves project APIs and static assets through one workspace Cloudflare Worker. Its Preview also hosts the Cloudflare Playwright MCP endpoint.

The workspace Worker remains useful as a whole-workspace integration surface. It must continue to build and deploy independently from the project Workers. Independent project deployments must not remove or silently repurpose the workspace Worker.

## 3. Target topology

Each project has one stable Production Worker. Each pull request receives a separate Cloudflare Workers Preview for every registered project.

Worker names are derived deterministically from validated project IDs using the creator-<project-id> naming convention. Preview names are derived from the pull request number using pr-<number>. Cloudflare forms each Preview URL from the Preview name, Worker name, and account workers.dev subdomain.

There is one Production Worker per project, not one newly named Worker per pull request. A later commit to the same pull request updates that project's existing Preview. Different pull requests have separate Preview identities and do not overwrite one another.

## 4. Deployment lifecycle

### Pull-request Preview

1. An eligible pull request requests Preview through the existing /preview workflow.
2. The workflow builds the prospective merge commit and produces one standalone Worker artifact for every registered project.
3. The credentialed deployment job validates each artifact and Wrangler configuration against a strict trusted schema.
4. The deployment job creates or updates the named Preview for each project Worker, using Development-only bindings and secrets.
5. The pull request receives the workspace integration Preview URL and a list of project-specific Preview URLs.
6. The workflow smoke-tests each project Preview's root response and project health endpoint.
7. Closing the pull request deletes its Preview from every registered project Worker and the workspace integration Worker.

### Production

- Production deployment remains a deliberate, manually authorized action from the protected main branch.
- The workflow requires successful validation for the exact main commit and the existing Production environment approval.
- The workflow builds project Workers only for projects selected in releases/portfolio.json.
- Each selected project deploys to its own stable Worker. Deploying one project must not update another project's Worker or the workspace integration Worker.
- Production secrets are available only in the protected deployment job. PR-controlled code never receives them.
- A deployment failure fails the overall workflow and is reported as a partial deployment if earlier project Workers were already updated.

## 5. Security and resource boundaries

- PR-controlled source is built without Cloudflare deployment credentials.
- Credentialed jobs check out trusted deployment configuration and validate untrusted artifacts before deployment.
- Preview uses separately configured Preview bindings, variables, secrets, and test resources. It must not receive Production credentials or write access to Production data.
- Project IDs are validated before deriving Worker names. Project manifests cannot choose arbitrary Worker names, bindings, permissions, or secrets.
- Worker server bundles remain private to the Worker upload. Only static project build output is exposed through the Assets binding.
- The workspace Worker and project Workers have independent deployment lifecycles.
- Deployment logs identify project, PR or release, source commit, environment, Worker name, and result. Secret values are never logged.

## 6. Deployment coverage and acceptance criteria

Preview deployment covers every project registered in projects/index.json. Production deployment covers every project selected in releases/portfolio.json. Registration alone does not grant Production eligibility; a project must have an approved immutable release selected in the Production portfolio.

The implementation is complete only when all of the following are demonstrated:

- [ ] Every registered project builds into its own portable Worker artifact using its existing project build output and pinned server-capability dependency closure.
- [ ] Every registered project receives an isolated Preview for the same pull request.
- [ ] A later commit updates the matching Preview URL instead of creating another Preview identity.
- [ ] Two concurrent pull requests have distinct Preview identities for every project.
- [ ] Closing a pull request removes its Preview for every registered project.
- [ ] Every Production portfolio project deploys to its own stable Worker.
- [ ] A project deployment changes only that project's Worker.
- [ ] Preview and Production bindings, secrets, and resources are isolated.
- [ ] PR-controlled code never receives Production deployment credentials.
- [ ] Artifact validation rejects unexpected Worker names, bindings, assets, secrets, and configuration keys.
- [ ] Each project Preview passes a deployed health check.
- [ ] Deployment results identify the exact source commit and project Worker.
- [ ] Failed or partial deployments are reported accurately; no workflow reports success when any selected project deployment failed.
- [ ] The workspace integration Worker, its Preview, and its hosted MCP endpoint continue to operate independently.

The workflows must not special-case a single application. Project coverage is derived from the validated registry for Preview and the validated Production portfolio for Production.

## 7. Implementation sequence

1. Build standalone Worker artifacts from each selected project's portable build output and its pinned server-capability dependency closure.
2. Generate project-scoped Wrangler configurations using trusted tooling and deterministic Worker names.
3. Extend the existing PR Preview workflow to deploy an isolated Cloudflare Workers Preview for every registered project.
4. Keep the existing workspace Preview and MCP endpoint as the whole-workspace integration Preview.
5. Extend the existing Production workflow to deploy every Production portfolio project to its own Worker after the current validation and approval gates.
6. Add strict artifact/config validation, per-project Preview smoke checks, and PR-close cleanup.
7. Record deployment identity and result for each project. Document rollback using Cloudflare's retained Worker deployments and verify the procedure before claiming rollback is validated.

## 8. Explicit non-goals

- Changing the existing project/capability distribution model or release authority.
- Replacing the project/capability manifests, registries, dependency model, or immutable release tags.
- Creating a separately named Worker for every pull request.
- Removing the workspace integration Worker or its MCP Preview.
- Allowing project manifests or pull-request source to grant deployment permissions, secrets, bindings, or arbitrary Worker names.

## 9. Cloudflare Preview constraints

Use Cloudflare Workers Previews for pull-request isolation. Do not use aliased Version URLs for pull-request testing: Version URLs use the uploaded version's production resources and are not isolated Preview environments.

Cloudflare Workers Previews provide a separate environment per branch or pull request under the same Worker, with their own Preview variables, secrets, bindings, and URL. Wrangler 4.135.0 or later supports this lifecycle. The existing deployment workflows already pin Wrangler 4.136.3.

Preview URLs use the form pr-<number>-creator-<project-id>.<account-subdomain>.workers.dev. The same Preview name and Worker name are used for create, update, and delete operations.

## 10. Existing implementation boundaries

The current project build pipeline already emits project-specific server artifacts under _build/projects/<project-id> and static assets under the project route in _site. The independent Worker build uses the portable project artifact and the same pinned server capability artifacts, then generates a one-project runtime registry and root-scoped static asset directory.

The current workspace Production and Preview workflows remain in place. The independent Worker deployment is added to those workflows without making the workspace Worker a dependency of project runtime execution.

The project portfolio currently selects Home for Production. Other registered projects receive independent PR Previews but are not deployed to Production until explicitly included in the Production portfolio with an approved immutable release.
