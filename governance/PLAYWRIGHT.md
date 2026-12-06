# Playwright operations

Browser execution is a separately configurable platform capability with Cloudflare Browser Run and self-hosted container providers. Both implement the same operations and session contract. Start with [platform/browser/README.md](../platform/browser/README.md) for provider selection, isolation, lifecycle, security, monitoring and self-hosted deployment.

The self-hosted provider currently uses isolated BrowserContexts in one bounded Chromium container. It is single-replica; do not scale horizontally without durable session placement and routing. Configure HTTPS/private ingress and host-level egress restrictions before connecting a Worker.