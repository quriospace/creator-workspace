# Platform event system

## Purpose

The platform event system is a cross-cutting contract for observable work across build, test, live test, deployment, migrations, orchestration and package validation. It is not owned by the CLI or validation subsystem.

## Contract

Import `createPlatformEventBus` and `publishPlatformEvent` from `@creator-workspace/platform-contracts`. Each bus is scoped to an operation or command and is passed explicitly to producers. There is no process-global singleton.

Every event has:
- `eventId`: unique event identifier.
- `type`: namespaced event type, such as `operation.started` or `validation.check.output`.
- `source`: package or subsystem that produced it.
- `operationId`: operation correlation identifier when applicable.
- `correlationId`: defaults to `operationId`, and may link related work.
- `timestamp`: ISO-8601 timestamp.
- `data`: immutable domain payload.

Subscribers are invoked in registration order and awaited. This gives deterministic delivery and backpressure. Subscriber errors propagate to the publisher; consumers that must not affect operation success should isolate their own errors. A subscriber can unsubscribe, and the owner closes the bus after the operation completes.

## Ownership

- **Producers** publish lifecycle, progress, domain and output events. They must not format terminal output or choose a persistence destination.
- **Consumers** decide whether to render, persist, forward, aggregate or ignore events.
- **CLI** is a presentation consumer. Human-readable and JSON-lines output are implemented at the CLI boundary.
- **Operation journal** remains durable history, distinct from the live event channel. It can be implemented as an event consumer without becoming the event transport.
- **Orchestration** coordinates workflows and forwards the same bus to the underlying operation packages.

Event payloads must not contain credentials, tokens, secret values or provider-private configuration. Use safe diagnostics and stable identifiers. Do not publish large result objects; publish the relevant status and identifiers instead.

## Event naming

Use lowercase dot-separated names with a domain/action shape. Common lifecycle events are `operation.started`, `operation.output`, `operation.completed`, and `operation.failed`. Domain-specific events should use a clear prefix, for example `migration.completed`, `test.group.started`, `workflow.operation.completed`, or `validation.package.failed`.

Consumers should tolerate unknown event types so packages can add domain events without coupling producers to every consumer.
