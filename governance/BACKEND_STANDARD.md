# Legacy workspace backend standard v2

> Legacy workspace guidance: this describes `capabilities/supabase-data/`, `project.json` and the root workspace builder. New package apps use `packages/capabilities/data`, provider packages and the package application contract.

Supabase is optional. `capabilities/supabase-data/client/index.ts` contains canonical reusable anonymous-demo and app-scoped record helpers. Projects opt in via `project.json`, declare the versioned `@creator-workspace/supabase-data` client package and its Supabase SDK dependency, and supply their own client factory and stable app ID. The workspace build resolves the local capability package; publish the package before an extracted project installs it independently. The default starter has no Supabase SDK. Do not copy helper implementations into projects.

Use separate Development and Production Supabase projects when persistence is needed. Preview uses Development public variables only; Production uses Production public variables. Vite variables are public; never expose service-role keys, private tokens or DB passwords. Supabase Auth owns credentials and sessions; PostgreSQL RLS is the authorization boundary. Use app_id and auth.uid()-derived owner_id in record policies. Project manifests expose independent `features.login` and `features.anonymous_login` switches; both default to false. The Supabase Data client helpers also default both modes to disabled and require explicit per-project options. Anonymous sign-in requires a fresh CAPTCHA/Turnstile token. Never copy production data into Development.

Run static backend checks on migration/capability changes and manually run the synthetic two-user RLS and event-trigger SQL tests against Development. CI does not connect to Supabase. See [Testing](TESTING.md).


## Anonymous demo CAPTCHA decision

Idea Garden keeps its app-level Supabase CAPTCHA requirement for anonymous sign-in. The workspace Turnstile gate and Supabase Auth CAPTCHA serve separate checks; do not remove the app-level widget or reuse the workspace-gate token as the Supabase CAPTCHA token. Revisit a single-challenge experience only as a separately designed Auth integration that preserves abuse protection. This PR does not change the Supabase CAPTCHA policy or weaken anonymous sign-in protection.
