# Browser MCP Preview tool

This package owns the standalone Preview-only Cloudflare Playwright MCP Worker. It uses the official Playwright MCP agent, Browser Run, the WorkspaceMCP Durable Object, OAuth 2.1 with PKCE S256, Turnstile and a Development passphrase.

The Worker is deployed independently from consumer applications through the trusted deploy-browser-mcp-preview workflow. The build job has no deployment credentials. The deployment job checks the exact PR revision, uses trusted Wrangler configuration and receives Development-only credentials.

Do not add a Production profile or reuse Production resources. Use synthetic, disposable browser content only.
