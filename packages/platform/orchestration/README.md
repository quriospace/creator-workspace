# Platform orchestration

Sequences named application workflows and forwards shared execution context and events between operation packages. It owns workflow stage order, not validation policy, target selection, check execution or aggregate results. Those responsibilities belong to `@creator-workspace/platform-validation`.

Import from `@creator-workspace/platform-orchestration`. Applications and providers remain independent of this package. It does not own GitHub event handling, dependency installation or provider implementation.
