# Consumer setup

## Create an application

Create a deployable application package under `packages/apps/<application-id>`. Give it its own `package.json`, application contract v2, build script, Worker entry point, browser code where needed, Wrangler configurations, tests and optional migration declarations.

The application owns product behavior, dependencies, build output, tests, live-test assertions and SQL migrations. It must not implement GitHub authorization, protected-environment policy or infrastructure-provider mechanics.

## Dependencies

Declare reusable capabilities and infrastructure providers as package dependencies using their package names and semver ranges. Internal packages are linked by npm workspaces in the monorepo. Do not use repository-relative `file:` dependencies or application `postinstall` scripts that traverse sibling package directories.

The platform packages are operation executors, not application dependencies for request-time Worker code. The runtime composes the capability and host-service packages declared by the application.

## Local development

Install the workspace dependency graph once from the repository root:

```sh
npm install --ignore-scripts --no-audit --no-fund
```

Then run application-owned scripts and platform commands:

```sh
npm test --prefix packages/apps/<application-id>
npm run build --prefix packages/apps/<application-id>
cw test --app <application-id>
cw build --app <application-id>
```

See the [CLI reference](../docs/CLI.md) for all commands and options.

## Deployment and data

Each application has separate Preview and Production profiles. Preview uses the Development GitHub Environment and Development resources. Production uses the protected Production environment and is available only through a manual dispatch from `main`.

If an application needs persistence, use its package-owned migrations and the provider-neutral data capability. Configure separate Development and Production backend resources. Never put service-role keys, database passwords or other secrets in browser variables.

Database migrations are explicit plan/apply operations. They are not run by build, deployment or Worker startup:

```sh
cw workflow migrate plan --app <application-id> --profile preview
cw workflow migrate apply --app <application-id> --profile preview
```

## Validation

Package validation is manual. Every package's `must` group is selected by default; use `--package` to narrow validation or `--group` to select another declared group:

```sh
cw validate packages --group must
cw validate packages --group all
cw validate packages --package @creator-workspace/platform-registry
```

Do not maintain manual lists of package installation commands in GitHub workflows. The root npm workspace declares package discovery and dependency linking.
