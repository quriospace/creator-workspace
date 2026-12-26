# Platform foundation

Shared infrastructure used by multiple platform capabilities. It currently owns argv-based process invocation (including Windows command-shim handling) and the scoped, ordered platform event bus. Event envelopes are created and validated by `@creator-workspace/platform-contracts`; this package owns delivery and process execution.

Import from `@creator-workspace/platform-foundation`. Keep capability-specific policy and lifecycle behavior in its owning package. Do not move code here merely because it is reused once; additions must be low-level primitives with multiple independent platform consumers. This package does not own operation orchestration, diagnostics persistence, Git workspace policy or provider behavior.
