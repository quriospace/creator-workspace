# Platform orchestration

Coordinates canonical application workflow stages and package validation. It owns stage ordering and aggregate results, but not GitHub event handling or dependency installation.

Import from `@creator-workspace/platform-orchestration`. Applications and providers remain independent of this package.
