# Application hosting and Preview environments

Each package application is an independently deployed Cloudflare Worker with its own artifact, Worker source, configuration, runtime bindings, tests and migration contract. The repository root is not a deployable Worker. There is no root portfolio site, path router or Home application.

Preview and Production use separate GitHub environments and isolated resources. Preview builds and tests the exact prospective PR merge revision without deployment credentials. Deployment uses the trusted platform/provider boundary and inspected artifacts. Production deploys the exact validated main revision after explicit confirmation and protected-environment approval.

The standalone Browser MCP tool is a separate Preview-only Worker under packages/tools/browser-mcp. It is not embedded in application Workers, receives a per-PR Worker name, is cleaned up when the PR closes and has no Production deployment.
