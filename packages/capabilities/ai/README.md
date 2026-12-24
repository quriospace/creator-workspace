# AI capability

Provider-neutral application capability for text generation and AI status operations. It declares the `ai.provider.generate` and `ai.provider.status` requirements and exposes the corresponding application-facing services.

Import the public API from `@creator-workspace/capability-ai`. Provider composition is owned by the request-time runtime; this package does not configure Cloudflare bindings or credentials.
