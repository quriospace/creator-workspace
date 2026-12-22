# Platform operations

The package platform is operated through an application package and the `cw` CLI. Application packages own their build, tests, manifest, deployment declaration and migration declaration. The platform owns reusable operation contracts and execution.

## Package boundaries

- **Registry** discovers and validates application/package manifests, resolves application selectors and derives local package dependency relationships.
- **Operation packages** implement build, test, live-test, deployment and migration behavior. They do not depend on GitHub or the registry.
- **Orchestration** coordinates named application workflows and package validation. It owns canonical stage order and aggregate operation results, not the underlying operations.
- **CLI** is the public command adapter. GitHub Actions remains responsible for event authorization, exact revision checks, permissions, environments, approvals, concurrency and artifacts.

See [Platform orchestration](PLATFORM_ORCHESTRATION.md) for dependency direction and public package boundaries.

## Local commands

From an application package after installing its declared dependencies:

```sh
npm exec --prefix packages/apps/idea-garden -- cw apps list
npm exec --prefix packages/apps/idea-garden -- cw test
APP_CONFIG_IDENTITY_HUB_URL=https://identity-hub-preview.quriospace.workers.dev \
  npm exec --prefix packages/apps/idea-garden -- cw build
```

The CLI resolves applications from the repository's declared application roots. `cw apps list` displays discovered applications; `cw apps resolve --app <id-or-path>` validates and resolves one. Build and test commands can target one application; `--all` is limited to sequential build and local-test operations.

The CLI loads `.env` by default or a selected file with `--env-file`. Shell variables take precedence. Environment files must be regular, non-symlink files and must not be committed. Build commands receive only the app's declared build-environment allowlist.

## Named workflows

The deploy workflow has one canonical sequence:

```text
prepare: test -> build
deploy:  deploy the prepared artifact
verify:  live test
all:     prepare -> deploy -> verify
```

Run all stages locally:

```sh
cw workflow deploy --app idea-garden --profile preview
```

GitHub runs the same stages in separate jobs:

```sh
cw workflow deploy --stage prepare --app idea-garden --profile preview
cw workflow deploy --stage deploy --app idea-garden --profile preview --artifact packages/apps/idea-garden/dist
cw workflow deploy --stage verify --app idea-garden --profile preview
```

Build/test and live verification run without deployment credentials. Only the deploy stage receives the selected GitHub Environment's credentials. GitHub transfers the prepared artifact and rechecks the exact PR or main revision before deployment.

Migrations are explicit plan/apply operations and are separate from build, deploy and Worker startup:

```sh
cw workflow migrate plan --app idea-garden --profile preview
cw workflow migrate apply --app idea-garden --profile preview
```

## Package validation

Each package may declare `creatorWorkspaceValidation.watch` and named `groups` in its `package.json`. The registry validates declarations, discovers local `file:` dependency edges and selects changed packages plus transitive dependents. The `all` tier is derived as the deduplicated union of declared groups; it is not repeated in manifests.

```sh
cw validate packages --contracts-only
cw validate packages --variant must
cw validate packages --variant browser
cw validate packages --variant all
cw validate packages --package @creator-workspace/platform-contracts
cw validate packages --scope changed --base <base-sha> --head <head-sha>
```

Changed-scope validation requires both exact revisions and fails closed if Git cannot compare them. Unknown changed paths select every package rather than silently skipping validation.

The GitHub workflow supports PR validation checks, trusted `/validate-workspace` and `/validate-package` comments, and manual dispatch. Exact triggers, check names and environment policy are documented in [GitHub Actions operations](../governance/GITHUB_WORKFLOW.md).

## Deployment security

Preview builds and tests the exact prospective PR merge revision without deployment credentials. The deployment job uses that same revision, rechecks PR HEAD/base/merge and successful exact-HEAD validation, then deploys with isolated Development credentials. This deliberately trusts authorized same-repository PR code with Development credentials. Keep Development credentials, Workers and data isolated from Production and least-privilege.

Production runs only from the exact validated `main` revision inside the protected Production environment. It requires explicit dispatch confirmation and the environment's approval boundary. Build, tests and live tests do not receive deployment credentials.

The Cloudflare deployment provider stages Workers without public entry points when runtime secrets are declared, installs secrets through Wrangler stdin, and then activates the original configuration. This is not an atomic Cloudflare transaction; inspect structured results before retrying. A failed rollback requires immediate operator action to disable the Worker endpoint and routes.

## Results and operation journal

Every operation returns a structured result with operation, application ID, profile where applicable, source revision, status, timestamps, data and normalized diagnostics. Use `--json` for compact output or `--result-file` to write a result. Results must never contain credential values.

The CLI writes append-only lifecycle events to `.creator-workspace/operations.jsonl` within the application package. This is an audit/recovery record, not an automatic retry engine. Inspect the last event and confirm an operation is safe to repeat before retrying.

## Generic GitHub command adapter

An authorized contributor can comment on an open same-repository PR with a single-line command beginning `cw ` or `/cw `. The workflow checks out the exact PR HEAD, resolves one application through the CLI, installs that application's dependency graph without credentials, and then executes the command with the Development GitHub Environment. The CLI parses quoting and arguments; the workflow never evaluates the comment as shell code.

Manual dispatch accepts the same command text but is restricted to main, uses the Production GitHub Environment and requires explicit confirmation. Profile-aware commands are pinned by the CLI to `preview` for PR comments or `production` for manual dispatch; a conflicting explicit profile is rejected. The workflow reports the structured result and whether the PR HEAD changed during execution. A changed HEAD is reported, not used as an automatic abort or retry condition.
