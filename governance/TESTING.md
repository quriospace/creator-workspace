# Legacy workspace testing boundaries

> Legacy workspace validation: this file documents the root workspace/project validation groups. Package applications have a separate contract, provider, application and workflow validation suite in `.github/workflows/validate-package-platform.yml`.

The authoritative workflow inventory, triggers, validation gates, runner selection, check names and manual operating procedure are documented in [GitHub workflow operations](GITHUB_WORKFLOW.md). This file describes what the validation suites cover, not how Actions are triggered.

The validation workflow performs shared change detection and runs selected validation groups in parallel:

- **Workspace:** route normalization/collision tests, runtime API tests, runtime registry tests, workflow syntax, script syntax, static Preview Wrangler configuration tests, project creation, isolated project builds and assembled Preview/Production build checks. It installs the pinned Preview-only MCP build dependencies and bundles the Preview Worker with the official Cloudflare Playwright MCP. This build does not initialize MCP or invoke browser tools.
- **Backend:** static Supabase schema, policy and data-contract validation.
- **Browser:** Playwright UI and API tests. Unit suites are not rerun inside browser tests.
- **Release:** validation of actual newly added PR release requests against their manifests and portfolio selection; rejection of modified/deleted/renamed existing requests; immutable tag creation, idempotency, multi-commit push handling and portfolio publication tests.

The deployed application smoke test is shared by Preview and Production. `E2E_BASE_URL` only selects the URL; it does not select environment-specific expectations. The shared Playwright test verifies the deployed home Turnstile challenge, protected home API, platform health and optional Idea Garden health. Preview additionally runs `tests/e2e/preview-security.spec.ts`, which verifies the Preview-only Idea Garden status API Turnstile contract. Production does not run that Preview-only assertion. The separate deployed Preview MCP smoke suite checks unauthenticated Streamable HTTP, SSE and SSE-message requests for OAuth bearer challenges; verifies protected-resource and authorization-server metadata, PKCE S256 and CIMD support; and checks the public MCP health endpoint. It does not authenticate an MCP client, call `tools/list`, validate tool input schemas, or invoke browser tools. The complete authenticated Browser Run session lifecycle—including same-session continuity and a fresh-session lifecycle—remains unverified.

## Manual Development-only MCP verification

Use the isolated PR Preview and synthetic, disposable data only. This check requires the configured Development OAuth, Turnstile and Browser Run services; it is deliberately not part of unattended CI.

1. Authorize a disposable MCP client through the Preview OAuth flow using PKCE S256 and the configured Turnstile/passphrase gate.
2. Call `tools/list` with the authenticated client and inspect the returned tool names and input schemas.
3. Invoke only a non-destructive browser operation against a synthetic test page; do not access personal accounts or production data.
4. Reuse the same authenticated MCP session to confirm session continuity, then create a separate fresh session and confirm it does not inherit the first session's browser state.
5. Revoke or expire the test authorization and confirm protected MCP routes reject subsequent requests.

Record the Preview URL, test date, client/session identifiers (non-secret), and pass/fail outcomes. Never record access tokens, passphrases, Turnstile tokens or other credentials.

Markdown documentation does not need a separate scope category: documentation-only diffs in root documentation files, `governance/` and `docs/` select no application jobs. Markdown under project, capability, starter or other build-input paths follows its owning path's validation mapping. Unknown source, test, script or configuration paths select every validation group rather than silently skipping checks.

The scope artifact retains the validated base and head SHAs. The validation workflow checks that the PR HEAD and base have not changed before marking the PR validation check successful. Main validation is attached to the exact main commit and is rejected if main advances during the run.

Validation, Preview deployment and Production deployment are separate decisions. Validation never deploys. Preview and Production each independently verify the latest successful validation check for the exact target SHA before acting. Production additionally checks main freshness before modifying Worker secrets and again before deployment. the standalone Preview cleanup workflow runs on PR closure and can be manually dispatched for an existing PR, while the separate release-tagging workflow runs after a validated merge.

The Preview artifact validator checks the compiled Worker, public portfolio and project manifests, normalized route uniqueness, public/private artifact boundaries and forbidden files. Home is a normal project at the root route; Preview validation no longer depends on the retired generated `creator/profile.json`.

Each project is built independently from its own package manifest and build script. The workspace runtime registry consumes compiled project server artifacts, not project source files. Backend checks are static; the synthetic two-user RLS and event-trigger SQL scripts remain manual Development database tests.


## Local test tiers

Use Node 22. The fast suite is dependency-light and can run directly from a checkout without installing workspace packages:

```sh
npm run test:fast
```

It runs the change-scope, route, Preview configuration, behavioral Preview revision-guard, OAuth, deployment-policy and repository-governance tests. The Preview revision-guard suite executes the actual `assertValidatedRevision` function extracted from the trusted pre-checkout workflow script. It covers matching SHAs, changed HEAD, changed base, and invalid or missing values for every SHA input. It also checks that the guard remains wired before checkout and that the build/deploy freshness checks remain present. These are real tests against the files in the current checkout; no GitHub validation action is needed to execute them. `tests/workflow-policy-behavior.test.mjs` likewise extracts and executes the actual authorization helpers, latest-successful-check selector and Production dispatch guard from the workflow scripts. It covers trusted and untrusted comment authors, exact versus near-match commands, open versus closed PRs, newer failed checks overriding older successes, and Production branch/confirmation rejection.

The remaining runtime, registry, AI Inference and Learning Assistant suites run after workspace dependencies are installed:

```sh
npm install --no-package-lock --no-audit --no-fund
npm run test:runtime
npm run test:runtime-registry
npm run test:ai-inference
npm run test:learning-assistant
```

These commands provide local feedback only. They do not create or complete the GitHub PR/Main validation check, verify Actions permissions and runner context, exercise workflow dispatch/comment authorization, or validate deployment-environment secrets. The explicit GitHub validation workflow remains authoritative for merge and deployment decisions; use the documented `/validate-workspace` request for PR validation.
