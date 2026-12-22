# Package validation

The `Validate package platform` GitHub Actions workflow is the authoritative automated package validation for this repository. It runs on pull requests that change package, test, workflow, script, documentation or governance paths, and on pushes to `main`.

The workflow installs and tests:

- Platform contracts, build, deployment, testing, migrations and CLI packages.
- Cloudflare and Supabase provider packages.
- The request-time runtime and reusable capability packages.
- Identity Hub and Idea Garden application packages.
- Deployment workflow policy tests.

It then runs the reference applications' platform test operations and builds both applications through the platform CLI. A successful run produces the `package-contracts` check. Exact workflow triggers, the check's use as a deployment gate and environment procedures are maintained in [GitHub Actions operations](GITHUB_WORKFLOW.md).

## Local package tests

Use Node 22. Install each package's declared dependencies before running its test script:

```sh
npm install --prefix packages/platform/contracts
npm test --prefix packages/platform/contracts

npm install --prefix packages/providers/cloudflare-deployment
npm test --prefix packages/providers/cloudflare-deployment

npm install --prefix packages/runtime
npm test --prefix packages/runtime

npm install --prefix packages/capabilities/identity
npm test --prefix packages/capabilities/identity

npm install --prefix packages/apps/idea-garden
npm test --prefix packages/apps/idea-garden
```

Run the platform test and build operations for an application with:

```sh
node packages/platform/cli/bin/cw.mjs test --app packages/apps/idea-garden
node packages/platform/cli/bin/cw.mjs build --app packages/apps/idea-garden
```

The application package's npm scripts may wrap these operations.

## Live tests and migrations

Live tests run against an explicitly deployed application Preview or Production URL and must not receive deployment credentials:

```sh
APP_BASE_URL=https://idea-garden-preview.quriospace.workers.dev \
  npm run test:live:preview --prefix packages/apps/idea-garden
```

Migrations are separate explicit plan/apply operations. A migration plan is read-only; applying migrations requires an explicit operation and the selected environment's database connection. Migration workflows are documented in [GitHub Actions operations](GITHUB_WORKFLOW.md), while migration semantics are in [Application-owned data](../docs/DATA.md).

## Browser tests

Browser tests belong to the application package that owns the user journey. Keep browser dependencies, configuration and assertions with that package. See [Browser verification and Playwright](PLAYWRIGHT.md).

## Validation limits

Package validation does not deploy applications, apply database migrations or verify Production resources. Application Preview and Production deployment workflows perform their own exact-revision authorization and app-owned live tests. Manual browser verification and database checks must be recorded separately from automated package test results.
