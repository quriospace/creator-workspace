# Platform orchestration

Coordinates application workflows and registry-driven validation. Validation composes package, app and workspace scopes, runs required owner-declared scripts, selects optional checks by tags, and aggregates results. Application build and local test operations are automatic in app validation; live tests and deployment dry runs can be exposed as explicitly tagged app-owned scripts.

Import from `@creator-workspace/platform-orchestration`. Applications and providers remain independent of this package. It does not own GitHub event handling, dependency installation or provider implementation.
