# Reusable capabilities

A capability is a first-class, independently versioned unit. It owns its manifest, package metadata (when applicable), source, documentation, changelog and append-only release request. It is registered in `capabilities/index.json`. Projects and other capabilities consume it through exact version pins.

## Structure

Each capability lives in `capabilities/<id>/` and contains:

- `capability.json`: identity, semantic version, build entries and exact capability dependencies
- `package.json`: package identity/version when applicable
- `client/` and/or `server/`: capability-owned implementation
- `README.md` and `CHANGELOG.md`: usage and release history

A capability may be client-only, server-only or provide both. Its source is built into `_build/capabilities/<id>/`; server entry points are bundled into a private `server.js`, while client packages are staged for project builds. The runtime composes only server capabilities required by selected projects.

## Dependencies

Projects and capabilities declare direct dependencies as immutable pins:

```json
{
  "id": "clock",
  "version": "1.0.0",
  "tag": "capability/clock/v1.0.0"
}
```

Capability dependencies are transitive. The build resolves the complete dependency closure from exact tags in Production and from the current PR source in Preview. A single deployed runtime currently requires one selected version per capability ID; conflicting versions fail validation instead of silently choosing one.

Projects must not import capability implementation files through relative paths. They consume declared client packages or server services.

## AI Inference

The optional `ai-inference` capability provides a server-side, provider-neutral text-generation service. It currently uses Native Workers AI role-based messages. It does not expose a public endpoint; domain capabilities consume it through trusted runtime composition. Learning Assistant is the planned first domain consumer.

## Learning Assistant

The `learning-assistant` domain capability owns educational workflows, trusted instructions, age-appropriate behaviour and learner-facing validation. It depends on `ai-inference` and is the supported first consumer of that technical capability. Projects consume its client API rather than depending directly on AI Inference.

## Releasing a capability

Update `capability.json`, `capabilities/index.json`, package version (if present) and `CHANGELOG.md`, then add `releases/requests/capability-<id>-v<version>.json`. The merged release request creates the immutable tag `capability/<id>/v<version>`. Consumers must explicitly update their version pins to adopt the new release.
