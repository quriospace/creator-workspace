# Platform CLI

The `cw` command-line executable for workspace, package and app discovery, validation, build/test/deployment/migration operations and named workflows.

- Executable: `cw` (from `bin/cw.mjs`).
- This is a CLI-only package; it does not expose a supported programmatic root API.
- Full command syntax and examples: [CLI reference](../../../docs/CLI.md).

Validation scopes are `packages`, `apps` and `workspaces`; selectors resolve through the platform registry. The executable dispatches to platform packages. Its parser, environment loader and command runner are implementation details, not consumer APIs. The CLI does not own provider installation or request-time runtime composition.

Validation summaries and `--json` output include the validation inventory: discovered, selected and eligible targets, planned checks, executed checks and per-check outcomes. Package validation automatically infers required `unit-tests` from `scripts.test` without package-wide opt-in metadata. The structured result is also persisted by platform-observability in the command run.
Validation commands use `.output` by default; `--output-dir` and `CW_OUTPUT_DIR` override the location.
