# Reusable capabilities

A capability is a versioned, independently consumable module that a project may opt into. It may provide browser packages, UI, server API modules and services. Capabilities can depend on other capabilities through declared dependencies in `capability.json`; projects list only direct opt-ins in `project.json`.

Client capabilities expose stable package names and versions. The workspace build resolves the local package for Preview/Production; an extracted project uses the same package dependency from its package registry. Publish a capability package before an extracted project needs to install it independently. Server capability modules are composed into the common runtime from their declared entry points.

Projects must not import capability implementation files by relative path. Use the capability's declared client package or server service contract.
