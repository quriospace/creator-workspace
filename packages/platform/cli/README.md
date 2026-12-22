# Platform CLI

The `cw` command-line interface for application discovery, package validation, build/test/deployment/migration operations and named workflows.

- Executable: `cw` (from `bin/cw.mjs`).
- Public module API: `@creator-workspace/platform-cli`.
- Full command syntax and examples: [CLI reference](../../../docs/CLI.md).

The CLI dispatches to platform packages. It does not own provider installation or request-time runtime composition.
