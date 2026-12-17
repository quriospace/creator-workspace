# Idea Garden — progress

## Current state

Version 0.3.0 is an independently buildable application package. It owns its React/Vite UI, Supabase browser integration, authenticated Learning Assistant Worker endpoint, build command, lifecycle hooks and Cloudflare Worker configuration. It no longer imports private capability packages or the shared platform runtime.

The platform package invokes the application lifecycle in a fixed order, supplies a bounded public utility/context API, validates the portable artifact and performs Cloudflare deployment. Deployment credentials are excluded from lifecycle hook context.

## Implemented

- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Direct Supabase SDK integration with anonymous CAPTCHA-protected sign-in and owner-scoped app records.
- Application-owned Worker endpoint for Learning Assistant status and generation, with Supabase session validation and Cloudflare Workers AI.
- Function-based lifecycle exports for validation, preparation, build, artifact packaging, deployment preparation and post-deployment verification.
- Independent Cloudflare Worker configuration with static asset binding and Workers AI binding.
- No platform runtime code in the deployed application artifact.
- Existing RLS ownership/membership policies and two-context Playwright isolation coverage remain the data-security baseline.

## Verification boundaries

- The platform package has deterministic lifecycle-order, artifact-safety and path-safety tests.
- The independent application build check copies Idea Garden outside the repository and installs only its declared npm dependencies.
- CI must run the new platform tests, independent application build and existing workspace validation.
- A live Cloudflare deployment and HTTP verification are part of the temporary `/deploy-idea-garden` workflow. GitHub's `issue_comment` workflow executes from the default branch, so the command becomes usable after this PR is merged; it deploys the current `main` application package, not an unmerged PR revision.
- Live Supabase anonymous sign-in and live Workers AI output still require manual verification with the configured Development Supabase/Turnstile and Cloudflare account.
- AI-specific rate limiting, usage accounting, aggregate cost controls and a kill switch remain outstanding before broad access.

## Next

1. Run the PR validation suite and fix any failures.
2. After merge, comment `/deploy-idea-garden` on the merged PR to exercise the real deployment and HTTP verification path.
3. Manually verify CAPTCHA-protected sign-in, private CRUD, and Learning Assistant with synthetic data.
