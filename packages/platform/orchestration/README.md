# Platform orchestration

Sequences named application workflows and forwards shared execution context and events between operation packages. It owns workflow stage order, not validation policy, target selection, check execution or aggregate validation results. Those responsibilities belong to `@creator-workspace/platform-validation`.

The `runSteps` utility is an in-memory task sequencer for the CLI lifecycle. It creates a task for the sequence and child tasks for each step, publishes lifecycle and output events, and applies dependency blocking. It does not inspect output directories, capture logs to files, redact or persist output, or aggregate durable run records. Those are observability responsibilities.

Import from `@creator-workspace/platform-orchestration`. Applications and providers remain independent of this package. It does not own GitHub event handling, dependency installation or provider implementation.
