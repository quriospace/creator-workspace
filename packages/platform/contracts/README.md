# Platform contracts

Small, versioned JavaScript contracts shared by platform operations, providers and application manifests. The package validates application/provider declarations and operation request, context, artifact and result shapes.

Import from `@creator-workspace/platform-contracts`. Operational orchestration, journaling, package discovery and general utilities do not belong here. `OPERATION_KINDS` is the contract-level operation vocabulary accepted by request, context and result validators; it is not the CLI command inventory.

## Platform events

Platform events are a core cross-package interface, not a validation or CLI feature. Producers publish immutable, namespaced events through an explicitly supplied event bus. The envelope carries an event ID, timestamp, source, operation ID, correlation ID and immutable data payload. Producers do not write terminal output or depend on a particular consumer.

Create a scoped bus with `createPlatformEventBus()`, subscribe with `subscribe(listener)`, and publish with `publishPlatformEvent(bus, event)` or `bus.publish(event)`. Delivery is awaited in registration order. Listener failures propagate to the publisher, so consumers that persist or forward events can enforce their own reliability policy. Unsubscribe listeners and close the bus when the owning operation ends.

Consumers may render events, persist them, forward them to a UI or integration, or ignore them. The CLI is one consumer; the operation journal is a separate persistence concern. Event payloads should contain operational metadata and safe diagnostics, never credentials or secret values.

The package is JavaScript-only and intentionally publishes no TypeScript declarations.
