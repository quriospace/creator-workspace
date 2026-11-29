# Creator Workspace Kit

An agent-first GitHub template for building, previewing and publishing small creator projects.

## Start here
1. Use **Use this template** to create an independent repository.
2. Read `AGENTS.md` and `governance/SESSION_PLAYBOOK.md` in your AI coding session.
3. Connect the repository to GitHub and Cloudflare Workers Builds. Follow `governance/PREVIEW_HOSTING.md`.
4. Describe an idea in ordinary language. The agent works on a branch, uses Playwright to inspect the app when browser tooling is available, and saves changes through GitHub.
5. Push to a `work/<id>/<task>` or `experiment/<id>/<task>` branch to create a Worker preview. Open one PR when the work is ready.
6. Merge a reviewed release request to create an immutable project tag and publish only when explicitly selected.

## Standard stack
- New interactive projects: React + TypeScript + Vite.
- Existing static HTML/CSS/JavaScript projects remain supported.
- Hosting and branch previews: Cloudflare Workers Static Assets and Workers Builds.
- Shared backend: Supabase Auth, PostgreSQL and Row Level Security.
- Browser automation: Playwright test runner and optional Playwright MCP server for AI clients that support MCP.

## Included
- Agent instructions and session-resume workflow
- Project metadata, templates, schemas and creation/build scripts
- Shared Supabase backend conventions and migration
- Playwright browser tests and interactive browser capability instructions
- Cloudflare Worker build/deploy configuration
- Release tagging and template contribution/synchronization guidance

## Core rules
- `main` is approved history. Never work or commit directly on it.
- A PR represents a coherent, completed change.
- Project releases point to immutable tags, not branches.
- Template-generated repositories are independent; updates do not sync automatically. Follow `governance/TEMPLATE_SYNC.md`.
- Keep credentials and personal data out of Git and public previews. Use a trusted adult for cloud-account permissions and public deployment.
