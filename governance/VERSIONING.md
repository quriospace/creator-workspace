# Versions and portfolio

Use MAJOR.MINOR.PATCH: PATCH for fixes, MINOR for compatible features, MAJOR for substantial redesigns or breaking changes. A version is a completed milestone, not every commit.

## Release workflow

A release is proposed in a normal PR. Include all release intent in that PR:
1. Update the project's `project.json` current_version and `CHANGELOG.md`.
2. Add an append-only `releases/requests/<id>-v<version>.json`.
3. Set `publish: true` only when the release should appear publicly.
4. For a public release, add the exact project/version/tag entry to `portfolio/portfolio.json` in the same PR. For a tag-only release, leave the portfolio unchanged.
5. Validate and preview the PR. Merge only after explicit human approval.
6. After the merge commit passes workspace validation, the Production workflow creates the immutable tag and then builds/deploys the reviewed portfolio selection.

Merge is the release approval. Automation does not make a follow-up commit to main or change the portfolio after approval. Tag creation runs before the production build, so the selected tag exists when the Worker is assembled.

Requests are append-only. Never edit, rename or delete a merged request, reuse a version tag, or move an existing tag. A correction requires a new patch version and request file.

## Portfolio

`portfolio/portfolio.json` selects exact immutable project tags. Public release selection is reviewed in the same PR as the release request. Manual corrections and rollbacks also use normal PRs; never reset main or rewrite project files.
