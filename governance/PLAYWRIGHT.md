# Playwright operations

Browser execution is a provider-agnostic platform capability. The session coordinator owns application session IDs, lifecycle, tab state and REST/MCP sharing; Cloudflare Browser Run and self-hosted Playwright implement the same execution contract.

See [platform/browser/README.md](../platform/browser/README.md) for provider selection, self-hosted deployment, isolation, lifecycle, monitoring and security prerequisites.

The self-hosted provider currently uses isolated BrowserContexts in one bounded Chromium container. It is single-replica; do not scale horizontally without durable session placement and routing. Existing Browser Run Durable Objects are lazily migrated on their next authenticated session request. Session ownership is workspace-deployment scoped today, not per-user.
