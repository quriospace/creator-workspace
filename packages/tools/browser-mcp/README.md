# Browser MCP developer tool

Browser MCP is an independently deployed developer tool, not a contract-v2 application. The package registers itself with `creatorWorkspaceTool` and is operated through the platform CLI:

```sh
cw tools list
cw tools deploy --tool browser-mcp --profile preview
cw tools cleanup --tool browser-mcp --pull-request 42
```

The deploy command runs package dependency setup, tests, build, Cloudflare deployment and post-deployment OAuth/health smoke verification. The package owns its Worker, OAuth 2.1/PKCE, Turnstile, exact-host browser egress policy, Browser Run binding, Durable Object, OAuth KV namespace, Wrangler configuration and resource cleanup. Platform orchestration owns command sequencing, environment isolation, lifecycle events and results. GitHub Actions uses only the generic `.github/workflows/cw-command.yml` adapter.

A PR comment deploys an isolated PR Worker and OAuth KV namespace. A non-main manual dispatch deploys the shared Development Worker. Both use the Development GitHub Environment and the `preview` platform profile. Production deployment is not supported. When a same-repository PR targeting `main` closes, the generic command workflow checks out the trusted base SHA and runs the PR cleanup command.

Configure the Development environment's `BROWSER_MCP_ALLOWED_DOMAINS` as comma-separated exact DNS hostnames. Also configure `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`, `DEVELOPMENT_TURNSTILE_SECRET_KEY` and `DEVELOPMENT_MCP_OAUTH_PASSPHRASE`. The OAuth passphrase must be at least 32 characters. Do not use wildcards, IP addresses, schemes, ports or paths in the domain allowlist.

Use synthetic, disposable, non-sensitive browser content only. Never connect personal accounts or enter real credentials. Browser MCP is not a replacement for application-owned Playwright CI suites.
