# Package versioning

Package versions are declared in each package's `package.json` and package contract. Reusable packages should use deliberate semantic versions and document breaking changes in their package README or changelog.

Local `file:` dependencies are used while packages are developed together in this monorepo. Publishing packages and replacing local dependencies when extracting an application are separate distribution concerns.
