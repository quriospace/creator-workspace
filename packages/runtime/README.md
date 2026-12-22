# Request-time runtime

Composes manifest-declared capabilities and their providers for application request handling. It remains separate from platform build, test, deployment, migration and package orchestration.

The supported package-root API is `createCapabilityRuntimeFromManifest()` for manifest-based composition and `createTurnstileGate()` for the shared access gate. Lower-level composition and provider-validation helpers remain internal implementation details.

Runtime dependencies should be limited to the capabilities and providers actually used by the application.
