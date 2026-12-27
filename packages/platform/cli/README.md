# Platform CLI

The `cw` command-line executable for workspace, package and app discovery, validation, build/test/deployment/migration operations and named workflows.

- Executable: `cw` (from `bin/cw.mjs`).
- This is a CLI-only package; it does not expose a supported programmatic root API.
- Full command syntax and examples: [CLI reference](../../../docs/CLI.md).

Validation scopes are `packages`, `apps` and `workspaces`; selectors resolve through the platform registry. The executable dispatches to platform packages. Its parser, environment loader and command runner are implementation details, not consumer APIs. The CLI does not own provider installation or request-time runtime composition.
