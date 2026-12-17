# Initial package-based application experiment

This document records the initial implementation introduced by PR #56.

The current target architecture and versioned application, deployment-provider, and capability contracts are defined in [Creator Workspace package architecture](./CREATOR_WORKSPACE_ARCHITECTURE.md).

The initial implementation established independent npm-compatible application packages, an application-owned build command, platform lifecycle orchestration, portable-artifact inspection, and exact-HEAD GitHub deployment orchestration. Its first Cloudflare-specific adapter was intentionally a starting point; the provider-neutral contract and capability runtime are established by the follow-up architecture work.

The initial package-based implementation does not depend on the legacy project registry, portfolio catalogue, or shared Worker composition. The long-term migration direction is to replace the legacy application model after the package system reaches the required capability and operational parity.
