# Application hosting and Preview environments

Each application package owns its Worker source, artifact, Wrangler configuration, runtime bindings, tests and optional migration contract. Applications are deployed independently through the platform deployment operation and the Cloudflare deployment provider.

Preview and Production are separate profiles. Preview maps to the Development GitHub Environment and Development resources. Production maps to the protected Production GitHub Environment and Production resources.

The reusable `.github/workflows/deploy-app.yml` workflow coordinates application operations:

- Preview builds and tests the exact prospective PR merge revision without deployment credentials, deploys the inspected artifact with Development credentials, and runs app-owned live tests without deployment credentials.
- Production tests and builds the exact validated `main` revision, deploys inside the protected Production environment, and runs app-owned live tests without deployment credentials.
- Both profiles use the application package's declared provider configuration and runtime binding allowlist.

Database migrations are separate explicit operations. They are not run during build, deployment or Worker startup. See [GitHub Actions operations](GITHUB_WORKFLOW.md) and [Platform operations](../docs/PLATFORM_OPERATIONS.md).
