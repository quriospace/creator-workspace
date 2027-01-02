# Platform orchestration

Sequences named application workflows and forwards shared execution context and events between operation packages. It owns workflow stage order, not validation policy, target selection, check execution or aggregate validation results. Those responsibilities belong to `@creator-workspace/platform-validation`.

The `runSteps` utility is an in-memory task sequencer for the CLI lifecycle. It creates a task for the sequence and child tasks for each step, publishes lifecycle and output events, applies dependency blocking, and uses the CLI-provided shared redactor for failure diagnostics and output tails before they are printed or published as task failures. If result validation fails after a subprocess exits, the task record retains both the validation error and subprocess exit diagnostic/output tail. The CLI includes these lifecycle records and structured validation failures in the command result envelope so GitHub reports do not discard the failure context. It does not inspect output directories, capture logs to files, or aggregate durable run records; observability owns durable capture and persistence.

Import from `@creator-workspace/platform-orchestration`. Applications and providers remain independent of this package. It does not own GitHub event handling, dependency installation or provider implementation.
