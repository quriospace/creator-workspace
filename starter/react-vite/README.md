# {{PROJECT_TITLE}}

{{PROJECT_SUMMARY}}

## Stack
React + TypeScript + Vite. The app builds to a relative-path static bundle for Cloudflare Workers Static Assets.

## Local development
From the repository root, install dependencies once, then run:
`npm exec -- vite projects/{{PROJECT_ID}} --host 0.0.0.0`

Build this app with:
`npm exec -- vite build projects/{{PROJECT_ID}} --config projects/{{PROJECT_ID}}/vite.config.ts --outDir ../../dist/projects/{{PROJECT_ID}}`

## Supabase
Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the workspace's Supabase project. These are public browser settings; RLS must protect every table. Never use a service-role or secret key here.

## Browser automation
Use the repository Playwright runner for browser tests and the Playwright MCP server when the connected AI client supports MCP. See `governance/PLAYWRIGHT.md`.
