# Application registry and workflow orchestration

## Decision

Keep application discovery, single-operation execution and end-to-end workflow coordination as separate responsibilities.

- **Application registry** discovers contract-v2 applications from repository-local roots and resolves a selector to one validated application. It owns no build, test, deployment or migration behavior.
- **Operation packages** remain independently executable libraries. Build builds; testing runs local/live tests; deployment deploys an already-built, verified artifact; migrations plans/applies explicit database changes. None depends on orchestration.
- **Workflow orchestration** coordinates a named end-to-end application workflow. It owns the workflow plan, operation order, stage transitions, shared application context, lifecycle journal and aggregate result. It calls operation packages; it does not reimplement their work.
- **CLI** is the stable command adapter for both people and automation. A single-operation command calls the selected operation package directly after registry resolution. A workflow command calls workflow orchestration.
- **GitHub Actions** is a trusted control-plane adapter. It invokes the same CLI/workflow entry point, while retaining responsibility for event authorization, exact Git revision checks, permissions, concurrency, protected environments, secret injection and cross-job artifact hand-off.

There is no explicit registration service today. Applications self-describe through their `creatorWorkspace` package manifest and are discovered from configured roots. Therefore the correct term is **application registry/discovery**, not registration.

## Current flow

The current implementation has one package called `platform-orchestration`, but its public surface combines three concerns:

1. `discoverApplications()` and `resolveApplication()` are reusable registry functions.
2. `runWorkspaceOperation()` is a generic single-operation dispatcher.
3. The CLI routes even standalone `build`, `test`, `deploy` and `migrate` commands through that dispatcher.

The operation packages themselves are already independently callable. For example, `deployApplication()` accepts an application directory, profile and previously built artifact. It does not need orchestration to deploy.

GitHub deployment workflows call `cw` for individual operations, but also resolve application paths independently and manually describe the lifecycle sequence. That creates duplicated selection and lifecycle knowledge.

## Target flow

### Standalone operation

```text
Developer or automation
        |
        v
      cw deploy
        |
        v
 Application registry -----> selected application contract
        |
        v
 Platform deployment package
        |
        v
 Deployment provider
```

The deployment package can also be imported and called directly by another trusted program. It must not depend on the registry, CLI or orchestration. The registry is needed only by repository-level entry points that accept application IDs or workspace paths.

### End-to-end application workflow

```text
Developer: cw workflow deploy --profile preview
GitHub:    cw workflow deploy --profile preview --stage build|deploy|verify
                         |
                         v
              Application registry
                         |
                         v
              Workflow orchestration
                 |       |       |
                 v       v       v
               test    build   deploy   live-test
                 |       |       |          |
                 +-------+-------+----------+
                         |
                         v
               Aggregate workflow result
```

The named workflow owns the canonical stage plan and calls the operation packages in order. A local invocation can execute the complete sequence in one process. GitHub invokes the same workflow stages across separate jobs where security requires process boundaries.

The staged GitHub form is intentional, not a second implementation: Preview build/test must run without deployment credentials; deployment must run in the isolated Development environment with only deployment credentials; live verification must run without those credentials. GitHub job dependencies, exact-revision rechecks, protected environments and artifact hand-off remain in YAML/control-plane code. The platform workflow definition owns which application operations each stage performs and the data contract passed between stages.

Production uses the same workflow definition but a trusted Production profile and exact validated `main` revision. Its environment approval and authorization remain outside application-controlled code.

### Migration workflow

Migrations remain an explicit named workflow with `plan` or `apply` intent. Orchestration resolves the application and delegates to the migration package. It does not silently include migrations in deployment. GitHub's Preview/Production migration entry points continue to enforce their distinct target environment, exact revision and confirmation requirements.

## Responsibility rules

1. Operation packages never import orchestration, the CLI, GitHub APIs or workflow policy.
2. The application registry never executes operations.
3. Orchestration imports operation packages and registry APIs; the reverse dependency is forbidden.
4. The CLI may call an operation package directly or call orchestration for a named workflow. It is an adapter, not the owner of lifecycle logic.
5. GitHub workflow YAML must not independently discover/validate application manifests or reproduce operation ordering. It may sequence security-separated stages and pass trusted context/artifacts.
6. Application manifests declare application-owned commands, tests, providers and paths. They never choose GitHub environments, supply credentials or authorize privileged execution.
7. Standalone tools such as Browser MCP are not contract-v2 applications and must not be forced into this application workflow contract.

## Consolidation and implementation checklist

- [ ] Extract application discovery and selector resolution from `platform-orchestration` into a focused application-registry package.
- [ ] Keep build, test, deployment and migration packages independently callable and remove any reverse dependency on orchestration.
- [ ] Add named workflow definitions and an orchestration API for complete local workflows and security-separated GitHub stages.
- [ ] Make standalone CLI commands call operation packages directly through registry resolution.
- [ ] Add a CLI workflow command used by both local developers and GitHub Actions.
- [ ] Replace duplicated GitHub application resolution with the registry-backed CLI.
- [ ] Replace YAML-owned application operation sequences with calls to the shared workflow stages while preserving job boundaries and credential isolation.
- [ ] Keep app-specific secret/environment authorization in trusted workflow configuration; do not let PR-controlled manifests request arbitrary secrets.
- [ ] Add focused registry, workflow-plan, stage-transition, failure, journal and CLI tests.
- [ ] Run package contracts, package-specific tests, actionlint and workflow policy tests on the integrated PR head.
- [ ] Verify Preview exact-revision, Development isolation, Production protection and migration authorization invariants. Do not trigger deployments or migrations as part of code validation.
