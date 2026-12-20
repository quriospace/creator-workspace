# Consumer setup

Create a new application as a package under packages/apps/<application-id>. Give it its own package.json, application contract, build script, Worker entrypoint, Wrangler configuration, tests and migration declarations. Do not add it to a root project registry or route it through a shared portfolio Worker.

Declare reusable capabilities and providers as package dependencies. Use local file: dependencies inside this monorepo and published package versions when extracting a package to another repository. Keep application-specific dependencies and build tools inside the application package.

Each application owns its artifact and Worker lifecycle. The platform validates the application contract, builds the declared artifact, stages the Worker source and delegates infrastructure operations to the selected provider. Preview and Production are separate profiles with isolated resources and GitHub environments.

Package owners declare protected paths and validation scripts in creatorWorkspaceValidation. Use /validate-package must for mandatory tests, /validate-package browser for Playwright suites and /validate-package all for the complete package suite. /validate-workspace remains an all-tier compatibility alias. Preview deployment uses /deploy-app-preview <application-id>; Production deployment is a manual workflow from main with explicit confirmation and protected-environment approval.

If an application needs persistence, use its package-owned migrations and the provider-neutral data capability. Configure separate Development and Production backend resources. Never put service-role keys or passwords in browser variables.
