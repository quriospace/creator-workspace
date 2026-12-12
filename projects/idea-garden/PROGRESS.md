# Idea Garden — progress

## Current state
Version 0.2.0 integrates the independently versioned `ai` capability through the shared `@creator-workspace/ai` client. The project is deployed in the PR Preview, which has the trusted Workers AI binding enabled; the status route reports availability without invoking inference. The demo is a full-width multi-turn chat with a browser-memory transcript and bounded recent-turn context; conversations are not persisted. Production remains disabled and Idea Garden is not selected for the public portfolio.

The Preview browser flow was manually verified in a fresh browser profile: Turnstile-protected anonymous demo sign-in succeeded and the garden opened. An existing browser profile had a stale Supabase refresh session that failed; using a fresh profile resolved the issue without application or Supabase configuration changes. Two manual Preview prompts reached live inference and returned relevant content; the second response visibly ended mid-sentence. This prompted a concise-answer/completion prompt update and a higher output-token ceiling. The updated behavior still requires a repeat browser check.

This security task adds default-on shared Turnstile protection for project UI and APIs, independent project login opt-ins, and OAuth 2.1 protection for Preview MCP over both Streamable HTTP and SSE. The MCP authorization flow uses a Turnstile challenge plus a shared private passphrase; it is not user identity authentication. The new security Worker and OAuth configuration have not yet been deployed to Preview.

## Version
0.2.0 — release requested; the immutable tag is created only after the request reaches `main`.

## Implemented
- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence.
- Turnstile-protected anonymous sign-in with one temporary identity per browser session.
- Shared Worker Turnstile gate for project pages, project APIs and shared capability APIs, with project opt-out.
- Independent project login and anonymous-login opt-ins, both disabled by default.
- Preview MCP OAuth 2.1 / PKCE design for `/mcp` and `/sse`, with a passphrase-protected, Turnstile-verified authorization page.
- Loading, empty, setup and error states.
- Shared workspace data contract and RLS ownership/membership policies.
- Development schema migrations, RLS helper ACL hardening and event-trigger smoke test.
- Synthetic two-user RLS regression test passed.
- Playwright coverage using two independent browser contexts and isolated Auth sessions. The test creates one idea per context, verifies cross-context invisibility, reloads both contexts and verifies persistence.
- Full-width AI chat using the independently versioned capability client, with a visible scrollable message thread, follow-up context, suggested prompts and a new-chat action.
- Chat messages remain in browser memory for the current session. Only the most recent transcript content fitting the 4,000-character context limit is sent with each follow-up; the server does not persist conversations.
- AI prompt guidance favors concise learner-facing responses, treats prior assistant turns as untrusted data and discourages internal narration; known leaked annotation patterns are filtered at the capability boundary. The output-token ceiling is 768.

## Verification boundaries
- Parent AI PR validation passed on commit `498d05e49bf381112dd6f8833bba8d742a2eb3be`, including workspace, backend, browser, release and required aggregate jobs. The security branch still requires its own GitHub Actions validation.
- The parent PR Preview build, deployment, MCP discovery and UI/project-manifest smoke checks passed before the security gate and OAuth changes. The updated Preview has not yet been deployed.
- Preview AI status was verified by the deployed smoke test; that check does not invoke inference. Two manual inference requests were relevant, but one response was cut off. The prompt and token ceiling have since been adjusted; the updated Preview behavior remains to be manually verified.
- The Playwright isolation test mocks the Supabase HTTP boundary. It verifies app-level session scoping, UI CRUD and reload behavior deterministically; it does not claim to exercise the live Supabase service.
- Database isolation is covered separately by the synthetic two-user RLS test and policy review.
- Live CAPTCHA-protected sign-in is not automated by the current Playwright test. The fresh-profile browser verification above is a manual Preview check.
- The new OAuth smoke test verifies 401 bearer challenges, protected-resource metadata, authorization-server metadata, PKCE S256, CIMD support and the public health endpoint; it does not submit the shared passphrase or invoke browser tools.

## Next
1. Configure the Development Turnstile secrets, MCP OAuth passphrase, and OAuth KV namespace ID in GitHub repository settings; then request a fresh Preview.
2. Verify the Turnstile gate and complete an OAuth connection to both `/mcp` and `/sse` using a supported MCP client; invoke only synthetic, non-sensitive browser content.
3. Re-run the multi-turn AI chat and confirm responses are complete and a new chat clears context.
4. After merge, verify immutable tags `capability/ai/v1.0.0`, `capability/supabase-data/v1.1.0` and `project/idea-garden/v0.2.0`. Keep Idea Garden off the public portfolio; Production AI remains disabled.
