# Platform contracts

Small, versioned JavaScript contracts shared by platform operations, providers and application manifests. The package validates application/provider declarations and operation request, context, artifact and result shapes.

Import from `@creator-workspace/platform-contracts`. Operational orchestration, journaling, package discovery and general utilities do not belong here. `OPERATION_KINDS` is the contract-level operation vocabulary accepted by request, context and result validators; it is not the CLI command inventory. CLI command availability is defined by the platform CLI.

The package is JavaScript-only and intentionally publishes no TypeScript declarations.
