# Platform event system

## Purpose

The platform event system is a cross-cutting contract for observable work across build, test, live test, deployment, migrations, orchestration and package validation. It is not owned by the CLI or validation subsystem.

## Contract

Import `createPlatformEvent` from `@creator-workspace/platform-contracts`, and import `createPlatformEventBus` and `publishPlatformEvent` from `@creator-workspace/platform-foundation`. Each bus is scoped to an operation or command and is passed explicitly to producers. There is no process-global singleton.

Every event has:
- `eventId`: unique event identifier.
- `type`: namespaced event type, such as `operation.started` or `validation.check.output`.
- `source`: package or subsystem that produced it.
- `operationId`: operation correlation identifier when applicable.
- `correlationId`: defaults to `operationId`, and may link related work.
- `taskId`: optional task that produced the event.
- `parentTaskId`: optional immediate parent task; full ancestry is reconstructed by walking task IDs.
- `timestamp`: ISO-8601 timestamp.
- `data`: immutable domain payload.

Event creation clones caller-owned payload data before recursively freezing the event copy; publishing never freezes or mutates the caller's objects. Subscribers are invoked in registration order and awaited. This gives deterministic delivery and backpressure. Subscriber errors propagate to the publisher; consumers that must not affect operation success should isolate their own errors. A subscriber can unsubscribe, and the owner closes the bus after the operation completes.

## Ownership

- **Producers** publish lifecycle, progress, domain and output events. They must not format terminal output or choose a persistence destination.
- **Consumers** decide whether to render, persist, forward, aggregate or ignore events.
- **CLI** is a presentation consumer. Human-readable and JSON-lines output are implemented at the CLI boundary.
- **Operation journal** remains durable history, distinct from the live event channel. It can be implemented as an event consumer without becoming the event transport.
- **Orchestration** creates child task scopes, coordinates workflows and publishes task lifecycle/output events.
- **Observability** is the sole consumer responsible for capture, redaction, persistence, task ancestry reconstruction and aggregate run results.

Event payloads must not contain credentials, tokens, secret values or provider-private configuration. Use safe diagnostics and stable identifiers. Do not publish large result objects; publish the relevant status and identifiers instead.

## Event naming

Use lowercase dot-separated names with a domain/action shape. Common lifecycle events are `operation.started`, `operation.output`, `operation.completed`, and `operation.failed`. Domain-specific events should use a clear prefix, for example `migration.completed`, `test.group.started`, `workflow.operation.completed`, or `validation.package.failed`.

Consumers should tolerate unknown event types so packages can add domain events without coupling producers to every consumer.


## Optional event and output lifecycle

`@creator-workspace/platform-observability` is an optional consumer package layered over this contract. It creates a run-scoped event bus, persists the ordered event stream, captures command and operation stdout/stderr, writes structured results and explicitly supplied artifacts, and finalizes a run manifest.

Producers remain unchanged: they publish through the platform event bus and do not write files. The package defaults to a workspace-local filesystem store and accepts a pluggable store implementing `writeFile(relativePath, content, { append })`. Storage failures are isolated from event producers and reported in the run manager's `storageErrors`; they are not silently treated as successful capture. When output capture is enabled, CLI finalization and close fail the command if any required write fails. The run manifest records the storage errors when it can still be persisted. CLI commands capture to `.output` by default. Child CLI processes attach to the owning run ID/path and append to its single event stream; only the owning manager finalizes the manifest. The manifest reconstructs task ancestry and aggregates operation statuses. Output events retain a bounded event preview while the shared stdout/stderr logs retain the redacted output stream.
