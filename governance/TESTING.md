# Testing boundaries

CI always runs workspace-structure validation and starter-file checks. Relevant project/build changes also run TypeScript checks and both production and branch-preview asset builds.

| Test group | Trigger paths | What it checks |
|---|---|---|
| Workspace structure | Every PR/push | Project registry, metadata, portfolio references, release tags and React/Vite typecheck configuration |
| Script syntax | `scripts/**`, validation workflow | Node and shell syntax |
| Project creation + builds | Project/template/starter files, build scripts, assets, portfolio and package config | Creates a fixture project, verifies generated README, browser-verification instructions and Supabase helpers, type-checks it, then builds production and preview output |
| Backend contract | `supabase/**`, backend validator, starter/project Supabase helper paths | Static schema, RLS and retained SQL regression-file checks; no live database connection |
| Playwright browser tests | E2E specs/config, Idea Garden UI, portfolio and root UI assets | Local portfolio and Idea Garden UI; two-browser isolation test mocks the Supabase HTTP boundary |\n| Kit AI Worker | `src/worker.js`, AI client, AI tests and Wrangler config | Request validation, bounded inputs/outputs, rate-limit fail-closed behavior, safe prompt construction, API routing and Wrangler dry-run bundle |
| Release automation | Release helper, requests, release workflow and portfolio manifest | Immutable/idempotent tag creation and validation that public portfolio selection is included in the reviewed release commit |

Interactive browser verification is primarily performed by the active coding session while implementing a task. It does not require a permanent test file and is not represented by the CI E2E suite. The maintained suite protects selected repeatable behaviours; it is not intended to encode every visual or functional change.

Documentation-only commits after the initial PR validation run only fast checks. A manual `workflow_dispatch` runs every group. When adding a test suite, update this table and its matcher in `.github/workflows/validate-workspace.yml`.

## Tests intentionally separate from CI

- `supabase/tests/rls_event_trigger_smoke.sql` is run manually against Development when event-trigger behavior changes.
- `supabase/tests/rls_isolation_manual.sql` is run manually with synthetic identities against Development when RLS policies change.
- These SQL files are not automatically executed by GitHub Actions. CI checks their presence and key assertions only.
- The unverified pgTAP schema test has been removed rather than treated as a passing test.
- CI builds do not connect to Supabase and do not require cloud credentials.
