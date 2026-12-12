# PR Preview environment

The PR Preview deployment uses the trusted `main` branch for Wrangler configuration and deployment credentials, while the built application artifact comes from the exact prospective PR merge commit. This trust boundary means every Preview-only Worker binding and Durable Object migration required by PR code must be added to the trusted `wrangler.preview.jsonc` and validated by the trusted deployment workflow before that PR can deploy.

## Preview Durable Objects

The official Playwright MCP endpoint is backed by the `WorkspaceMCP` Durable Object. The read-only Browser Run diagnostics MCP endpoint is backed by a separate `BrowserDiagnosticsMCP` Durable Object. The trusted Preview configuration declares both bindings and their ordered migrations:

- `v1`: `WorkspaceMCP`
- `v2`: `BrowserDiagnosticsMCP`

The deployment workflow verifies the exact binding names/classes and both migrations before invoking Wrangler. Production `wrangler.jsonc` remains unchanged and contains no Preview-only bindings.

## Safe Browser Run diagnostics

The diagnostics MCP endpoint is separate from the official browser-operation endpoint because the official Playwright MCP factory does not expose a supported custom-tool registration hook. Its `browser_diagnostics` tool reads only the Cloudflare Playwright SDK's current limits, active sessions and recent session history. It does not acquire, connect to, close or extend a browser session.

A diagnostics-only MCP verification must not invoke the browser-operation endpoint or initialize browser tools intentionally. The official Playwright factory is created at Worker module scope, and whether that initialization itself acquires a Browser Run session must be treated as unverified until provider-side session inventory confirms otherwise. Use only synthetic, disposable, non-sensitive content.

## Deployment flow

1. Ensure the trusted `main` Wrangler config and workflow support every Preview Durable Object class required by the PR artifact.
2. Comment `/preview` on the open PR.
3. Wait for the trusted workflow to build the prospective merge commit, validate the artifact and trusted config, deploy the isolated Worker Preview, and pass its ordinary application smoke tests.
4. Connect only to `/mcp/diagnostics` for a diagnostics-only check. Do not connect to `/mcp` or invoke browser-operation tools during that check.
5. Compare the diagnostic response with Cloudflare's provider-side active-session inventory before and after. If module initialization created a session, record it and close it through the provider dashboard immediately after verification.
6. Close the PR to trigger managed Preview cleanup when the Preview is no longer needed.
