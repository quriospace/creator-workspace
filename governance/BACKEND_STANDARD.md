# Workspace Backend Standard v2

Supabase is optional. `capabilities/supabase-data/client/index.ts` contains canonical reusable anonymous-demo and app-scoped record helpers. Projects opt in via `project.json`, declare the versioned `@creator-workspace/supabase-data` client package and its Supabase SDK dependency, and supply their own client factory and stable app ID. The workspace build resolves the local capability package; publish the package before an extracted project installs it independently. The default starter has no Supabase SDK. Do not copy helper implementations into projects.

Use separate Development and Production Supabase projects when persistence is needed. Preview uses Development public variables only; Production uses Production public variables. Vite variables are public; never expose service-role keys, private tokens or DB passwords. Supabase Auth owns credentials and sessions; PostgreSQL RLS is the authorization boundary. Use app_id and auth.uid()-derived owner_id in record policies. Public anonymous sign-in requires CAPTCHA/Turnstile and is disabled by default. Never copy production data into Development.

Run static backend checks on migration/capability changes and manually run the synthetic two-user RLS and event-trigger SQL tests against Development. CI does not connect to Supabase. See [Testing](TESTING.md).
