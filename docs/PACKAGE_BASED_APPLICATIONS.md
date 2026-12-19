# Package-based applications

The package-based system is the target model for independent Creator Workspace applications. It is distinct from the legacy workspace project pipeline.

## Application ownership

An app package owns its product code, dependencies, build script, tests, live-test assertions, migrations and operation declaration. Its build emits a portable `dist/` artifact. The app does not implement GitHub authorization, deployment credentials, environment approvals or infrastructure provider logic.

Applications declare contract v2 in `package.json`. See [Creator Workspace package architecture](./CREATOR_WORKSPACE_ARCHITECTURE.md) for the contract and boundaries and [Platform operations](./PLATFORM_OPERATIONS.md) for commands and workflow behavior.

## Platform packages

- `@creator-workspace/platform-contracts` — schemas and operation/provider contracts.
- `@creator-workspace/platform-build` — app build invocation and artifact inspection.
- `@creator-workspace/platform-deployment` — profile resolution and provider deployment orchestration.
- `@creator-workspace/platform-testing` — local and live test execution.
- `@creator-workspace/platform-migrations` — explicit migration plan/apply.
- `@creator-workspace/platform-cli` — thin `cw` command dispatcher.

The request-time `@creator-workspace/runtime` remains separate and does not import operation executors.

## Development and distribution

The monorepo uses local `file:` dependencies while packages are developed together. Publishing packages and replacing those dependencies when extracting an application are separate distribution concerns, not prerequisites for this architecture.
