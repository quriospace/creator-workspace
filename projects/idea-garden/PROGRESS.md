# Idea Garden — progress

## Current state
Version 0.2.0 integrates the independently versioned `ai` capability through the shared `@creator-workspace/ai` client. The project is deployed in the PR Preview, which has the trusted Workers AI binding enabled; the status route reports availability without invoking inference. The demo is a full-width multi-turn chat with a browser-memory transcript and bounded recent-turn context; conversations are not persisted. Production remains disabled and Idea Garden is not selected for the public portfolio.

The latest live reports show raw-output symptoms that the current prompt/cleanup safeguards have not resolved: Newton's third-law text repeats with literal `]]></s>` control tokens, and the fractions response appends repetitive notes before stopping mid-sentence. The photosynthesis practice response was cleaner. This is not considered resolved by the existing deterministic tests or earlier Preview smoke results.

The current AI capability sends one flattened prompt string to `env.AI.run()`, then cleans and validates the returned text. An isolated comparison has been added under `experiments/workers-ai-chat-comparison/`. It compares that prompt shape with native role-based Workers AI messages and the `workers-ai-provider` + Vercel AI SDK path, returning raw output without cleanup or retries. The first user-run Newton result showed malformed output from the flattened prompt path (including a length finish) and a clean native chat-messages response (stop finish). The AI SDK path initially failed because its system message was incorrectly included in `messages`; the experiment now passes system instructions separately and will rerun all four cases. This is preliminary evidence only, not a production decision. No change has been made to the production capability or Idea Garden integration.

## Version
0.2.0 — release requested; the immutable tag is created only after the request reaches `main`.

## Implemented
- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence.
- Turnstile-protected anonymous sign-in with one temporary identity per browser session.
- Loading, empty, setup and error states.
- Shared workspace data contract and RLS ownership/membership policies.
- Development schema migrations, RLS helper ACL hardening and event-trigger smoke test.
- Synthetic two-user RLS regression test passed.
- Playwright coverage using two independent browser contexts and isolated Auth sessions. The test creates one idea per context, verifies cross-context invisibility, reloads both contexts and verifies persistence.
- Full-width AI chat using the independently versioned capability client, with a visible scrollable message thread, follow-up context, suggested prompts and a new-chat action.
- Chat messages remain in browser memory for the current session. Only the most recent transcript content fitting the 4,000-character context limit is sent with each follow-up; the server does not persist conversations.
- AI tutor prompt requires concise learner-facing answers and disallows pipe-delimited fields, empty segments, repeated explanations, unrequested code and internal answer-planning disclosure. The capability normalizes empty pipe fields, deduplicates repeated fenced sections/paragraphs, strips unsolicited code, removes redundant closings, retries one malformed or truncated generation from the original request, and rejects a second unusable result.
- Idea statistics appear below the AI chat so the conversation is the primary feature.
- Root `tsx` development dependency pinned to the previously declared baseline version after Preview dependency installation attempted to fetch an unavailable newer release.

## Verification boundaries
- All six required validation jobs passed on code/workflow commit `09963e3be0e8c35d254edef03143916f666453fe` in run [#49041261009](https://github.com/quriospace/creator-workspace-kit/actions/runs/49041261009), including the AI response regressions, browser tests, workspace builds, backend checks and release checks.
- Preview run [#49041268471](https://github.com/quriospace/creator-workspace-kit/actions/runs/49041268471) built and deployed the prospective merge for that head. MCP discovery passed over Streamable HTTP and SSE, and the deployed UI smoke test passed.
- The PR adds four live AI inference checks for fractions, Newton's third law, a contextual Newton follow-up and photosynthesis practice questions. However, GitHub runs `issue_comment` Preview workflows from the default branch; the current default-branch workflow does not yet contain this PR's new AI smoke step. It will become active only after the workflow change is merged. The current Preview run therefore did not invoke live AI inference.
- Until the new smoke step is active, live model behavior still needs manual verification in the deployed Preview. The exact reported prompts should be checked for internal planning text, truncated output, empty pipe separators, repeated content and unsolicited code.
- Preview AI and MCP endpoints are unauthenticated and have no rate limiting. The planned live smoke uses only generic educational prompts and makes up to four model calls per explicit Preview request. Use synthetic, disposable, non-sensitive content only.
- The Playwright isolation test mocks the Supabase HTTP boundary. It verifies app-level session scoping, UI CRUD and reload behavior deterministically; it does not claim to exercise the live Supabase service.
- Database isolation is covered separately by the synthetic two-user RLS test and policy review.
- Live CAPTCHA-protected sign-in is not automated by the current Playwright test. The fresh-profile browser verification above is a manual Preview check.

## Next
1. Rerun the isolated three-strategy comparison against all four synthetic cases after the AI SDK integration correction; preserve raw outputs and note model finish metadata.
2. Decide whether the malformed content originates in prompt serialization/model output, provider handling, or the production cleanup/client path.
3. If evidence supports a different request format or provider, implement that change separately with regression tests and live Preview verification.
4. After merge, verify immutable tags `capability/ai/v1.0.0` and `project/idea-garden/v0.2.0`.
5. Verify the main-branch validation and downstream Production workflow triggered by the Worker configuration change; confirm Production retains `AI_ENABLED=false`.
6. Keep Idea Garden off the public portfolio. Publishing it and enabling Production inference require separate review and decisions.
