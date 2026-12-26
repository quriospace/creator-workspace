# Platform contracts

Small, versioned JavaScript contracts shared by platform operations, providers and application manifests. The package validates application/provider declarations and operation request, context, artifact and result shapes, and defines the immutable platform event envelope.

Import from `@creator-workspace/platform-contracts`. Operational orchestration, process execution, event delivery, journaling, package discovery and general utilities do not belong here. `OPERATION_KINDS` is the contract-level operation vocabulary accepted by request, context and result validators; it is not the CLI command inventory.

Platform event envelope creation is exported as `createPlatformEvent`. The scoped event bus and event publishing infrastructure are owned by `@creator-workspace/platform-foundation`.

The package is JavaScript-only and intentionally publishes no TypeScript declarations.
