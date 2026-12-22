# Consumer setup

## Create an application

Create a deployable application package under `packages/apps/<application-id>`. Give it its own `package.json`, application contract v2, build script, Worker entrypoint, Wrangler configurations, tests and optional migration declarations.

The application owns product behavior, dependencies, build output, tests, live-test assertions and SQL migrations. It must not implement GitHub authorization, protected-environment policy or infrastructure-provider mechanics.

## Dependencies

Declare reusable capabilities and infrastructure providers as package dependencies. Use local `file:` dependencies while developing packages in this monorepo. Keep application-specific dependencies and build tools inside the application package.

The platform packages are operation executors, not application dependencies for request-time Worker code. The runtime composes the capability and host-service packages declared by the application.

## Local development

Install the application dependency graph and run its package scripts:

```sh
npm install --prefix packages/apps/<application-id>
npm test --prefix packages/apps/<application-id>
npm run build --prefix packages/apps/<application-id>
```

Use the `cw` CLI for platform operations when the application script does not already invoke it:

```sh
node packages/platform/cli/bin/cw.mjs test --app packages/apps/<application-id>
node packages/platform/cli/bin/cw.mjs build --app packages/apps/<application-id>
```

## Deployment and data

Each application has separate Preview and Production profiles. Preview uses the Development GitHub Environment and resources. Production uses the protected Production environment and requires a manual workflow dispatch from `main` with explicit confirmation.

If an application needs persistence, use its package-owned migrations and the provider-neutral data capability. Configure separate Development and Production backend resources. Never put service-role keys, database passwords or other secrets in browser variables.

Database migrations are explicit plan/apply operations. They are not run by build, deployment or Worker startup. Use the application migration scripts or the corresponding manual GitHub Actions workflow.

## Validation coverage

The package-platform validation workflow runs automatically for relevant changes. When adding an application or reusable package, update its tests and ensure the package is included in the workflow's dependency installation and test steps. See [Package validation](TESTING.md) and [GitHub Actions operations](GITHUB_WORKFLOW.md).
