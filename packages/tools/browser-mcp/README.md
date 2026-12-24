# Browser MCP developer tool

Browser MCP is an independently deployed developer tool, not a contract-v2 application. It is operated through the shared platform CLI:

```sh
cw tools list
cw tools deploy --tool browser-mcp --profile preview
cw tools deploy --tool browser-mcp --profile production
```

The deploy command runs package dependency setup, tests, build, Cloudflare deployment and post-deployment OAuth/health smoke verification. The package owns its Worker, OAuth 2.1/PKCE, Turnstile, exact-host browser egress policy, Browser Run binding, Durable Object, OAuth KV namespace and Wrangler configuration. Platform orchestration owns command sequencing, environment isolation, lifecycle events and results. GitHub Actions uses only the generic `.github/workflows/cw-command.yml` adapter.

There are exactly two persistent deployment targets:

- **Preview:** `browser-mcp-preview` Worker and its OAuth KV namespace. PR comments and manual dispatches from non-main branches both deploy the exact checked-out revision here, using Development credentials.
- **Production:** `browser-mcp` Worker and its OAuth KV namespace. Manual dispatch from `main` deploys here, using Production credentials.

A PR comment does not create a per-PR Worker or KV namespace. There is no PR-specific cleanup lifecycle. The selected GitHub Environment supplies the credentials and settings for the target; the profile selects only Preview or Production.

Configure these values independently in both the Development and Production GitHub Environments:

- `BROWSER_MCP_ALLOWED_DOMAINS` (variable): comma-separated exact DNS hostnames.
- `BROWSER_MCP_TURNSTILE_SITE_KEY` (variable) and `BROWSER_MCP_TURNSTILE_SECRET_KEY` (secret): package runtime names supplied from the existing `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` GitHub settings.
- `BROWSER_MCP_OAUTH_PASSPHRASE` (secret): package runtime name supplied from the existing `MCP_OAUTH_PASSPHRASE` GitHub secret; it must contain at least 32 characters.
- `CLOUDFLARE_API_TOKEN` (secret) and `CLOUDFLARE_ACCOUNT_ID` (variable): existing Cloudflare deployment credentials.

Browser MCP uses one `BROWSER_MCP_*` environment contract consistently from the generic workflow through the package deploy script into Worker runtime bindings. The workflow exposes the existing GitHub Environment values under those package names; it does not create duplicate GitHub settings or use the application-only `APP_CONFIG_*` build configuration convention.

Do not use wildcards, IP addresses, schemes, ports or paths in the domain allowlist. Use synthetic, disposable, non-sensitive browser content only. Never connect personal accounts or enter real credentials. Browser MCP is not a replacement for application-owned Playwright CI suites.
