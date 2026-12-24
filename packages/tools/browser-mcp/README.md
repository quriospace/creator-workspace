# Browser MCP developer tool

Browser MCP is an independently deployed developer tool, not a contract-v2 application. It is operated through the shared platform CLI:

```sh
cw tools list
cw tools deploy --tool browser-mcp --profile preview
cw tools deploy --tool browser-mcp --profile production
```

The deploy command runs package dependency setup, tests, build, Cloudflare deployment and post-deployment OAuth/health smoke verification. The package owns its Worker, OAuth 2.1/PKCE, Turnstile, exact-host browser egress policy, Browser Run binding, Durable Object, OAuth KV namespace and Wrangler configuration. Platform orchestration owns command sequencing, environment isolation, lifecycle events and results. GitHub Actions uses only the generic `.github/workflows/cw-command.yml` adapter.

There are exactly two persistent deployment targets:

- **Preview:** `creator-workspace-browser-mcp` Worker and its OAuth KV namespace. PR comments and manual dispatches from non-main branches both deploy the exact checked-out revision here, using Development credentials.
- **Production:** `creator-workspace-browser-mcp-production` Worker and its OAuth KV namespace. Manual dispatch from `main` deploys here, using Production credentials.

A PR comment does not create a per-PR Worker or KV namespace. There is no PR-specific cleanup lifecycle. The selected GitHub Environment supplies the credentials and settings for the target; the profile selects only Preview or Production.

Configure these values independently in both the Development and Production GitHub Environments:

- `BROWSER_MCP_ALLOWED_DOMAINS` (variable): comma-separated exact DNS hostnames.
- `TURNSTILE_SITE_KEY` (variable) and `TURNSTILE_SECRET_KEY` (secret): reuse the existing shared Turnstile settings.
- `MCP_OAUTH_PASSPHRASE` (secret): reuse the existing MCP OAuth passphrase; it must contain at least 32 characters.
- `CLOUDFLARE_API_TOKEN` (secret) and `CLOUDFLARE_ACCOUNT_ID` (variable): existing Cloudflare deployment credentials.

Only the Browser-specific domain policy uses the `BROWSER_MCP_` prefix. Turnstile and OAuth settings retain their established shared names. The workflow maps those existing GitHub settings into the package execution environment; do not create duplicate Browser-prefixed GitHub settings.

Do not use wildcards, IP addresses, schemes, ports or paths in the domain allowlist. Use synthetic, disposable, non-sensitive browser content only. Never connect personal accounts or enter real credentials. Browser MCP is not a replacement for application-owned Playwright CI suites.
