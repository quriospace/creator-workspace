# Self-hosted Playwright provider

Run from this directory:

```sh
export BROWSER_API_TOKEN="$(openssl rand -hex 32)"
docker compose -f compose.yaml up --build -d
```

Configure the Worker with `BROWSER_PROVIDER=self-hosted`, `BROWSER_ENABLED=true`, `SELF_HOSTED_BROWSER_API_URL=https://your-private-browser-api.example`, and secret `SELF_HOSTED_BROWSER_API_TOKEN` equal to `BROWSER_API_TOKEN`. Bearer authentication is the default. `BROWSER_API_AUTH_MODE=none` and `SELF_HOSTED_BROWSER_API_AUTH_MODE=none` are allowed only for an isolated ephemeral Preview service; they are not Production settings. The compose port binds to host loopback only. Put a TLS reverse proxy or authenticated private tunnel in front; never expose port 8788 directly. Health is `GET /health`; capacity/uptime metrics are `GET /metrics` and follow the configured API authentication mode.

One BrowserContext is created per application session. Context cookies/storage/pages are isolated; sessions share one Chromium process and the container resource limits. The service enforces a bounded session count, serializes operations per session, expires idle contexts, closes contexts on shutdown and reports missing sessions after restart. Do not scale this in-memory service horizontally: use one replica until durable placement/leases and deterministic routing are implemented.

Apply outbound firewall policy to deny loopback, private, link-local and cloud metadata destinations. URL scheme checks do not prevent SSRF. The browser has outbound internet access for page navigation, but must not be able to reach internal control planes, Docker sockets or credentials. Use synthetic data only.
