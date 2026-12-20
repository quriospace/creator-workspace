# Preview environment

Consumer application Previews use the Development GitHub environment and Development resources. Never reuse Production credentials, data or service bindings. Build, test and dependency installation do not receive deployment credentials. Deployment authorization requires successful package-contracts and exact-HEAD must validation, and rejects stale PR HEAD/base/merge revisions.

The Browser MCP developer service has its own Preview Worker and Development-only Browser Run binding, OAuth KV namespace, Turnstile configuration and passphrase. Its build is credential-free; only the trusted deployment step receives Cloudflare and OAuth/Turnstile secrets. Each PR receives an isolated Worker and a close event deletes that Worker. It is not deployed to Production.

Use synthetic, disposable, non-sensitive content only. The OAuth passphrase is separate from Turnstile tokens and OAuth access tokens. Never place secrets in browser-visible configuration or logs.
