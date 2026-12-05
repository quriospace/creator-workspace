# {{PROJECT_TITLE}}

{{PROJECT_SUMMARY}}

## Project-owned files

- `project.json`: identity, version, optional capability dependencies and server entry point.
- `src/`: project-owned UI and domain logic.
- `server/`: project-owned API routes and a small structural runtime contract.
- `scripts/build.mjs`: this project's own build command.
- `assets/`: project-owned assets.
- `README.md`, `PROGRESS.md`, `CHANGELOG.md`: purpose and session continuity.

## Build independently

From this directory, run `npm install`, `npm run typecheck`, and `npm run build`. The resulting `dist/` directory is the deployment contract: static UI, `project.json`, and optional self-contained `server.js`.

The workspace assembler consumes these build artifacts. It does not compile project source or depend on this project remaining inside the workspace repository. Keep project dependencies and build steps inside this project.

## Optional capabilities

List capability IDs in `project.json` and consume client capabilities through their versioned package names. Do not import capability source by relative path or edit a central registry.
