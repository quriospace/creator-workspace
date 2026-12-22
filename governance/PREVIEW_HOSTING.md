# Application hosting and Preview environments

Each application package owns its Worker source, artifact, Wrangler configuration, runtime bindings, tests and optional migration contract. Applications are deployed independently through the platform deployment operation and the Cloudflare deployment provider.

Preview and Production are separate profiles. Preview maps to the Development GitHub Environment and Development resources. Production maps to the protected Production GitHub Environment and Production resources.

**Preview is not a sandbox.** The Preview deployment step executes platform/provider/application code from the authorized PR revision with Development credentials, and the deployed Preview Worker receives its declared Development runtime bindings. Keep Development credentials least-privilege and backing resources isolated, disposable and safe for PR-controlled code. Never reuse Production credentials or data.

This document is an overview only. The authoritative workflow triggers, revision checks, environment configuration and operator procedures are in [GitHub Actions operations](GITHUB_WORKFLOW.md). CLI behavior, artifact handling and Worker publication are in [Platform operations](../docs/PLATFORM_OPERATIONS.md). Migration ownership and semantics are in [Application-owned data](../docs/DATA.md).
