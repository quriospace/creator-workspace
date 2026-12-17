# Testing boundaries

The authoritative workflow inventory, triggers, validation gates, runner selection, check names and manual operating procedure are documented in [GitHub workflow operations](GITHUB_WORKFLOW.md). This file describes what the validation suites cover, not how Actions are triggered.

The validation workflow performs shared change detection and runs selected validation groups in parallel:

- **Workspace:** route normalization/collision tests, runtime API tests, runtime registry tests, workflow syntax, script syntax, static Preview Wrangler configuration tests, project creation, isolated project builds and assembled Preview/Production build checks. It installs the pinned Preview-only MCP build dependencies and bundles the Preview Worker with the official Cloudflare Playwright MCP. This build does not initialize MCP or invoke browser tools.
- **Backend:** static Supabase schema, policy and data-contract validation.
- **Browser:** Playwright UI and API tests. Unit suites are not rerun inside browser tests.
- **Release:** validation of actual newly added PR release requests against their manifests and portfolio selection; rejection of modified/deleted/renamed existing requests; immutable tag creation, idempotency, multi-commit push handling and portfolio publication tests.

The separate deployed Preview smoke suite initializes MCP over both Streamable HTTP and SSE, then calls `tools/list` and verifies the returned input schemas. Its Playwright smoke test checks the deployed application UI and project manifest. CI does not invoke MCP browser tools. The complete Browser Run session lifecycle—including same-session continuity and a fresh-session lifecycle—remains unverified.

Markdown documentation does not need a separate scope category: documentation-only diffs in root documentation files, `governance/` and `docs/` select no application jobs. Markdown under project, capability, starter or other build-input paths follows its owning path's validation mapping. Unknown source, test, script or configuration paths select every validation group rather than silently skipping checks.

The scope artifact retains the validated base and head SHAs. The validation workflow checks that the PR HEAD and base have not changed before marking the PR validation check successful. Main validation is attached to the exact main commit and is rejected if main advances during the run.

Validation, Preview deployment and Production deployment are separate decisions. Validation never deploys. Preview and Production each independently verify the latest successful validation check for the exact target SHA before acting. Production additionally checks main freshness before modifying Worker secrets and again before deployment. post-merge automation is separately responsible for Preview cleanup on closure and release tagging after a validated merge.

The Preview artifact validator checks the compiled Worker, public portfolio and project manifests, normalized route uniqueness, public/private artifact boundaries and forbidden files. Home is a normal project at the root route; Preview validation no longer depends on the retired generated `creator/profile.json`.

Each project is built independently from its own package manifest and build script. The workspace runtime registry consumes compiled project server artifacts, not project source files. Backend checks are static; the synthetic two-user RLS and event-trigger SQL scripts remain manual Development database tests.


## Local test tiers

Use Node 22. The fast suite is dependency-light and can run directly from a checkout without installing workspace packages:

```sh
npm run test:fast
```

It runs the change-scope, route, Preview configuration, behavioral Preview revision-guard, OAuth, deployment-policy and repository-governance tests. The Preview revision-guard suite executes the actual `assertValidatedRevision` function extracted from the trusted pre-checkout workflow script. It covers matching SHAs, changed HEAD, changed base, and invalid or missing values for every SHA input. It also checks that the guard remains wired before checkout and that the build/deploy freshness checks remain present. These are real tests against the files in the current checkout; no GitHub validation action is needed to execute them.

The remaining runtime, registry, AI Inference and Learning Assistant suites run after workspace dependencies are installed:

```sh
npm install --no-package-lock --no-audit --no-fund
npm run test:runtime
npm run test:runtime-registry
npm run test:ai-inference
npm run test:learning-assistant
```

These commands provide local feedback only. They do not create or complete the GitHub PR/Main validation check, verify Actions permissions and runner context, exercise workflow dispatch/comment authorization, or validate deployment-environment secrets. The explicit GitHub validation workflow remains authoritative for merge and deployment decisions; use the documented `/validate-workspace` request for PR validation.
