# Versions and portfolio

Use MAJOR.MINOR.PATCH. A release PR updates project.json and CHANGELOG.md, adds an append-only `releases/requests/<id>-v<version>.json`, and updates portfolio/portfolio.json only when publishing. Merge is approval; automation creates the immutable tag and deploys the reviewed selection without a follow-up commit.

Production retrieves each selected project's source from its immutable tag and invokes that project's own build command. The resulting static UI and optional self-contained server module are assembled with platform/capability runtime code from reviewed main. Preview invokes the same project build contract from the prospective PR merge commit. The workspace assembler never compiles project source itself.

Never edit/reuse/move a merged release request or tag; corrections require a new patch version. A project can be extracted to a separate repository without changing its source/build contract; its capability package dependencies must be published and resolvable there.
