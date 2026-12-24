# Browser MCP developer tool

Browser MCP is an independently deployed developer tool, not a contract-v2 application. The package registers itself with `creatorWorkspaceTool` and is operated through the platform CLI:

```sh
cw tools list
cw tools deploy --tool browser-mcp --profile preview
cw tools cleanup --tool browser-mcp --pull-request 42
```

The deploy command runs package dependency setup, tests, build, Cloudflare deployment and post-deployment OAuth/health smoke verification. The package owns its Worker, OAuth 2.1/PKCE, Turnstile, exact-host browser egress policy, Browser Run binding, Durable Object, OAuth KV namespace, Wrangler configuration and resource cleanup. Platform orchestration owns command sequencing, environment isolation, lifecycle events and results. GitHub Actions uses only the generic `.github/workflows/cw-command.yml` adapter.

A PR comment deploys an isolated PR Worker and OAuth KV namespace using Development credentials. A non-main manual dispatch deploys the shared Development Worker using Development credentials. A `main` dispatch deploys a separate Production Worker and OAuth KV namespace using Production credentials. The generic workflow chooses the environment and profile; the package owns the deployment targets. PR resources are cleaned up explicitly with `cw tools cleanup --tool browser-mcp --pull-request <number>` from an authorized command context; no automatic PR-close workflow is added.

Configure these values independently in both the Development and Production GitHub Environments: `BROWSER_MCP_ALLOWED_DOMAINS` (variable), `BROWSER_MCP_TURNSTILE_SITE_KEY` (variable), `BROWSER_MCP_TURNSTILE_SECRET_KEY` (secret) and `BROWSER_MCP_OAUTH_PASSPHRASE` (secret). The selected environment supplies its own values to the same package-level variable names. The OAuth passphrase must be at least 32 characters. Do not use wildcards, IP addresses, schemes, ports or paths in the domain allowlist.

Use synthetic, disposable, non-sensitive browser content only. Never connect personal accounts or enter real credentials. Browser MCP is not a replacement for application-owned Playwright CI suites.
