# Testing boundaries

CI always runs fast workspace-structure and starter-file checks. The first PR run compares the full PR with its base; subsequent pushes compare only changes since the previous validation run. More expensive checks run only when related files change.

| Test group | Trigger paths | What it checks |
|---|---|---|
| Workspace structure | Every PR/push | Project registry, metadata, portfolio references and release tags |
| Script syntax | `scripts/**`, validation workflow | Node and shell syntax |
| Project creation + builds | Project/template/starter files, build scripts, assets, portfolio and package config | Creates a fixture project, verifies copied Supabase helpers/SDK, then builds production and preview output |
| Backend contract | `supabase/**`, backend validator, starter/project Supabase helper paths | Static schema, RLS and retained SQL regression-file checks; no live database connection |
| Playwright browser tests | E2E specs/config, Idea Garden UI, portfolio and root UI assets | Local portfolio and Idea Garden UI; two-browser isolation test mocks the Supabase HTTP boundary |
| Release automation | Release helper, requests, release workflow and portfolio manifest | Immutable/idempotent tag and publish-request behavior |

Documentation-only commits after the initial PR validation run only the fast workspace-structure and starter-file checks. A manual `workflow_dispatch` runs every group. When adding a test suite, update this table and its matcher in `.github/workflows/validate-workspace.yml`.

## Tests intentionally separate from CI

- `supabase/tests/rls_event_trigger_smoke.sql` is run manually against the development database when event-trigger behavior changes.
- `supabase/tests/rls_isolation_manual.sql` is run manually with synthetic identities against the development database when RLS policies change.
- These SQL files are not automatically executed by GitHub Actions. CI checks their presence and key assertions only.
- The unverified pgTAP schema test has been removed rather than treated as a passing test.
