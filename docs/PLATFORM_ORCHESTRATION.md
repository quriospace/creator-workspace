# Application registry and workflow orchestration

## Responsibility boundaries

The platform has three distinct layers:

- **Application registry** discovers contract-v2 applications from repository-local roots, validates their manifests and resolves IDs or paths. It does not execute operations.
- **Operation packages** implement one operation each: build, local/live test, deployment or migration. They are independently callable and must not depend on the registry, orchestration, CLI or GitHub.
- **Workflow orchestration** coordinates named end-to-end workflows and package validation execution. It owns operation order, stage names, stage-to-operation mapping, lifecycle events, aggregate results, and the package-check execution engine. It calls operation packages and the registry; it does not implement their work.

The CLI is the public command adapter. Standalone application commands resolve an application through the registry and call the operation package directly. Named workflow commands resolve through the registry and invoke orchestration. Package validation is exposed as `cw validate packages`; the CLI calls the orchestration package public export, while registry discovery and package-owned check declarations remain separate. For package validation, the registry discovers package manifests, validates owner-declared checks, resolves local file: dependency edges and selects affected packages plus their dependents; orchestration installs and executes those packages' declared scripts. The `all` tier is derived as the deduplicated union of every declared check group, never stored in package manifests.

Git/GitHub is deliberately outside these packages. The registry and orchestration receive an application selector and explicit execution inputs; they do not inspect branches, commits, PRs, actors, GitHub events or repository authorization. A future Git integration, if required, must be a separate capability rather than an implicit dependency of either layer.

## Package public entrypoints

Packages that expose a Node.js public API map the package root export to `src/index.mjs` (the contracts package retains its conditional `types`/`import` mapping). Each `src/index.mjs` is a stable barrel: one named re-export per line from a sibling implementation module. It contains no implementation logic or imports. Implementation lives in purpose-named modules such as `registry.mjs` and `orchestration.mjs`. Application and tool `worker/index.mjs` files are runtime entrypoints, not package API barrels, and are intentionally outside this convention.

## Standalone operations

    cw deploy --app idea-garden --profile preview --artifact packages/apps/idea-garden/dist
           |
           v
    application registry
           |
           v
    deployment operation package
           |
           v
    deployment provider

The same applies to cw build, cw test, cw test:live and cw migrate plan|apply. Package validation uses `cw validate packages --variant must|browser|all`, `--package <package-id>`, or `--all-packages`; exact comparison revisions are supplied with `--base` and `--head`. Use `--contracts-only` to validate declarations without running package scripts. These commands do not pass through orchestration. Another trusted program can import the operation package directly and provide an application directory and explicit inputs without using the registry at all.

## Named end-to-end workflows

The deploy workflow owns this canonical operation sequence:

    prepare: test -> build
    deploy:  deploy
    verify:  live test
    all:     prepare -> deploy -> verify

Local execution can run the complete workflow:

    cw workflow deploy --app idea-garden --profile preview

GitHub invokes the same workflow definition in security-separated stages:

    cw workflow deploy --stage prepare --app packages/apps/idea-garden --profile preview
    cw workflow deploy --stage deploy --app packages/apps/idea-garden --profile preview --artifact packages/apps/idea-garden/dist
    cw workflow deploy --stage verify --app packages/apps/idea-garden --profile preview

The stage contract is defined once in the orchestration package. GitHub job boundaries remain explicit because build/test and live verification must not receive deployment credentials, while only the deployment stage receives isolated Development credentials. GitHub transfers the verified artifact between jobs and rechecks exact revisions immediately before deployment.

Migration is a separate named workflow and always requires explicit plan or apply intent:

    cw workflow migrate plan --app idea-garden --profile preview
    cw workflow migrate apply --app idea-garden --profile preview

Migrations are never silently included in deployment.

## GitHub Actions: thin application adapter, trusted security control plane

GitHub Actions remains responsible for event and actor authorization, exact PR HEAD/base/merge or validated-main revision checks, workflow permissions and token scope, concurrency, Development/Production environment selection and approvals, credential injection, and cross-job artifact transfer.

It delegates application discovery to cw apps resolve and application lifecycle sequencing to cw workflow deploy --stage or cw workflow migrate. The Preview comment adapter normalizes an accepted ID/path selector to the application ID before invoking the reusable workflow, keeping per-application concurrency keys stable while allowing registry-configured roots. YAML may express security-separated jobs and pass trusted inputs, but it must not implement manifest validation, application resolution or the order of application operations.

Application manifests never select GitHub environments, provide credentials or authorize privileged execution. App-specific secret mapping remains in trusted workflow configuration and cannot be requested by PR-controlled manifests.

## Registry discovery contract

There is no registration service. Applications self-describe through their creatorWorkspace package manifest. The registry checks the workspace root and direct children of configured roots, defaults to packages/apps and apps, supports creator-workspace.config.json with applications.roots, rejects symlinked roots/app directories/manifests, rejects duplicate IDs and paths outside the workspace, validates only a directly selected app for path selectors, and never scans node_modules, provider packages or capabilities as managed applications.

## Dependency direction

1. Operation packages depend on contracts and their own providers only.
2. Registry depends on application contracts only.
3. Orchestration depends on registry and operation packages.
4. CLI depends on registry, orchestration and operation packages.
5. GitHub Actions invokes the CLI but is not imported by platform packages.
6. Browser MCP remains a standalone tool package outside contract-v2 application workflows.

## Validation and safety

Registry, orchestration and CLI have independent package tests. The repository policy suite verifies dependency direction and workflow-stage usage. CI validation must run on the integrated PR revision. No deployment, Production operation or migration is part of code validation.

## Generic command execution

The CLI exposes a narrow command-text adapter for GitHub Actions. It parses one `cw ...` or `/cw ...` line into normal CLI arguments without invoking a shell. The adapter has separate `prepare` and `execute` modes: preparation validates the command/profile and resolves one application so GitHub can install its dependency graph without credentials; execution runs the same parsed command and writes the structured result file. The adapter does not authorize users or select GitHub environments—GitHub Actions owns those boundaries and supplies `CW_EXECUTION_PROFILE`.
