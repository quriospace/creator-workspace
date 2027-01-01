# Platform orchestration

Sequences named application workflows and forwards shared execution context and events between operation packages. It owns workflow stage order, not validation policy, target selection, check execution or aggregate validation results. Those responsibilities belong to `@creator-workspace/platform-validation`.

The package also exports `runSteps`, a reusable command-sequence executor for clients that need ordered subprocess steps, redacted step logs, continue-after-failure behavior, aggregate summaries and inspection of new CLI observability runs. Root validation and deployment npm scripts do not need local wrappers; they invoke the platform CLI directly.

Import from `@creator-workspace/platform-orchestration`. Applications and providers remain independent of this package. It does not own GitHub event handling, dependency installation or provider implementation.
