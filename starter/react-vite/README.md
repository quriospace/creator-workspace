# React + TypeScript + Vite starter
This starter intentionally has no Supabase SDK, auth or persistence dependency. Opt into capabilities only when needed. For Supabase, add supabase-data to project.json, install its declared client dependency and create a project-owned client adapter. See governance/PLATFORM_CONTRACT.md, governance/BACKEND_STANDARD.md and governance/PLAYWRIGHT.md.

For educational AI, opt into the independently versioned `ai` capability in `project.json` and import `@creator-workspace/ai`. Do not add provider credentials or direct model calls. AI is disabled by default and should not be enabled for a broad public audience without suitable identity or bot protection. See `governance/AI_STANDARD.md`.
