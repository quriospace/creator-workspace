# Package platform redesign

This document records the completed transition from the legacy project/workspace architecture to the package-based application platform.

The authoritative current architecture is documented in CREATOR_WORKSPACE_ARCHITECTURE.md and PACKAGE_BASED_APPLICATIONS.md. Operational contracts are documented in PLATFORM_OPERATIONS.md.

The legacy root Worker, Home portfolio, project registry, workspace assembler, project release tags and project-based Preview/Production workflows have been retired. Each app is an independently deployed package application. The Preview Browser MCP service is a separate developer-tool package, not a consumer application.
