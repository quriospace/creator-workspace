# Application hosting and Preview environments

Each application package owns its Worker source, artifact, Wrangler configuration, runtime bindings, tests and optional migration contract. Applications are deployed independently through the platform deployment operation and the Cloudflare deployment provider.

Preview and Production are separate profiles. Preview maps to the Development GitHub Environment and Development resources. Production maps to the protected Production GitHub Environment and Production resources.

**Preview is not a sandbox.** A PR command checks out the exact PR head revision and uses Development credentials only. A manual command dispatch from a non-main branch also uses Development; a dispatch from `main` uses Production. The deployed Preview Worker receives only its declared Development runtime bindings. Keep Development credentials least-privilege and backing resources isolated, disposable and safe for PR-controlled code. Never reuse Production credentials or data.

This document is an overview only. There are no automatic validation triggers. Authors choose which command to run; the workflow does not impose a package-validation or PR-author gate. The authoritative workflow triggers, revision selection and environment configuration are in [GitHub Actions operations](GITHUB_WORKFLOW.md). CLI behavior, artifact handling and Worker publication are in [Platform operations](../docs/PLATFORM_OPERATIONS.md). Migration ownership and semantics are in [Application-owned data](../docs/DATA.md).
