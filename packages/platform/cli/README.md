# Platform CLI

The `cw` command-line executable for workspace, package and app discovery, validation, generated-artifact cleanup, build/test/deployment/migration operations and named workflows.

- Executable: `cw` (from `bin/cw.mjs`).
- This is a CLI-only package; it does not expose a supported programmatic root API.
- Full command syntax and examples: [CLI reference](../../../docs/CLI.md).

Validation scopes are `packages`, `apps` and `workspaces`; selectors resolve through the platform registry. The executable dispatches to platform packages. Its parser, environment loader and command runner are implementation details, not consumer APIs. The CLI does not own provider installation or request-time runtime composition.

Validation summaries and `--json` output include discovered and selected targets, planned and executed checks, and per-check outcomes. Workspace and package validation automatically infer required `unit-tests` checks from each workspace root or package's `scripts.test` during pre-validation, without opt-in metadata. `cw validate workspaces` includes root workspace tests, package tests and application checks; `cw validate packages` remains package-scoped. The structured result is also persisted by platform-observability in the command run.
CLI commands use `.output` by default; `--output-dir` and `CW_OUTPUT_DIR` override the location. Child processes attach to the owning run rather than creating a second run.

`cw clean` delegates application artifact cleanup to `@creator-workspace/platform-workspaces` and command-output cleanup (`.output/`) to `@creator-workspace/platform-observability`. The `cw command run` lifecycle delegates subprocess sequencing and diagnostics inspection to `@creator-workspace/platform-orchestration`.
