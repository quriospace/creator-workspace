# Legacy PR Preview environment

> Legacy Preview environment: this document covers the shared PR-wide workspace Worker and root project pipeline. Package-app Preview uses independent application Workers and is documented in `docs/CREATOR_WORKSPACE_ARCHITECTURE.md` and `governance/GITHUB_WORKFLOW.md`.

This document covers Preview-specific resources, isolation and security. Workflow triggers, validation requirements, runner selection, cleanup and the developer procedure are maintained centrally in [GitHub workflow operations](GITHUB_WORKFLOW.md).

## Configuration and isolation

- Each PR receives an isolated Worker Preview named `pr-<number>`.
- PR source is built without Cloudflare credentials; the deploy job checks out trusted configuration.
- Use Development Supabase public build values and separately provisioned Preview resources only. Never reuse Production credentials or resources.
- `wrangler.preview.jsonc` owns Preview bindings and variables; `wrangler.jsonc` remains the Production configuration.
- Preview MCP endpoints are protected by OAuth 2.1 with PKCE; authorization additionally requires Turnstile and the shared Preview passphrase. The Preview AI endpoint remains unauthenticated and has no rate limiting. Use synthetic, disposable, non-sensitive content only.

## Integrations

The Preview uses Development Supabase values (`DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`) and the trusted `AI` binding with `AI_ENABLED=true`. Production keeps AI disabled.

Every deployed Preview exposes Cloudflare's official Playwright MCP over Streamable HTTP at `/mcp` and legacy SSE at `/sse` (with `/sse/message`). It uses the Preview-only `BROWSER` binding and `WorkspaceMCP` Durable Object; other requests continue through the standard application Worker.

The Preview smoke test verifies unauthenticated OAuth challenges for Streamable HTTP and SSE, protected-resource and authorization-server metadata, PKCE/CIMD discovery, and the public health response; it does not complete interactive authorization or invoke authenticated tools. Manual verification has confirmed successful ChatGPT OAuth and Streamable HTTP tool discovery/invocation, plus SSE tool listing in Cloudflare AI Playground. SSE invocation and the complete Browser Run session lifecycle are not claimed as verified. Cloudflare owns Browser Run sessions, quotas and inactivity expiry. See [Browser execution direction](BROWSER_EXECUTION_DIRECTION.md) for the current architecture and verification record. [Playwright guidance](PLAYWRIGHT.md) covers local and hosted test execution.

## MCP diagnostics

Preview MCP exceptions are logged with the Cloudflare Ray ID, request method/path, duration, exception class, and redacted message/stack. Never log request bodies, authorization headers, OAuth tokens, passphrases, or raw session IDs. Use the Ray ID to correlate a client-side failure with the Worker exception trace.

## Project-access Turnstile configuration

Preview uses the Development Turnstile site key, Siteverify secret and session-signing secret as Worker runtime configuration. They are separate from the MCP OAuth passphrase and OAuth KV binding. The shared project gate fails closed with an actionable 503 if any required value is absent or the signing secret is shorter than 32 characters. The OAuth authorization challenge remains a separate policy with its own action validation; sharing a Siteverify secret does not share sessions or authorization decisions.

Production requires GitHub Production environment variable `PRODUCTION_VITE_TURNSTILE_SITE_KEY` and secrets `PRODUCTION_TURNSTILE_SECRET_KEY` and `PRODUCTION_TURNSTILE_SESSION_SECRET`. The manual Production workflow validates these values before deploying and installs the Worker runtime secrets. The Production site key is also passed to the public client build as `VITE_TURNSTILE_SITE_KEY`; private Siteverify/signing secrets are never build variables.
