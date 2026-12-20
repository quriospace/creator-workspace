# Package validation

Every package owns a creatorWorkspaceValidation declaration in its package.json:

- watch: additional repository-relative glob patterns that protect integration files outside the package directory.
- groups.must: mandatory scripts. This group is required by Preview and Production deployment authorization.
- groups.browser: optional browser/Playwright scripts.
- groups.all: the complete suite and must include every command from must and browser.

The package directory is always protected. Local file: dependencies select transitive dependents automatically. Changes to shared package dependencies select their consumers. Unknown or unowned paths fail safe by selecting every package. Invalid declarations fail contract validation.

## Variants

- must: fast mandatory package tests and builds.
- browser: package-declared browser suites only.
- all: mandatory, browser and additional comprehensive tests.

Contract validation, workflow syntax and policy tests remain lightweight automatic checks on PR updates and main pushes. Package tests run on demand with /validate-package must|browser|all. /validate-workspace remains an all alias.

Validation is bound to the exact PR HEAD and base SHA or exact main commit. A changed revision invalidates the result. Deployment authorization triggers must validation if necessary and waits for an exact-revision success.

## Browser testing

Browser suites belong to the package that owns the UI or service. Declare a test:browser script in that package and include it in browser and all. Do not keep a repository-wide test directory or one central list of package paths. The Browser MCP developer service is separately maintained under packages/tools/browser-mcp; its authenticated Browser Run lifecycle is a manual Development-only verification, not an unattended CI test.
