# Cloudflare Workers hosting and project Previews

Each independently deployed project has its own Cloudflare Worker and Static Assets artifact. The root workspace prepares one selected project, its pinned capability closure, application output, and runtime registry. The platform package assembles the Worker from explicit inputs, preflights the full artifact tree, validates the packaged artifact, and invokes Wrangler. Project-owned `wrangler.jsonc` and `wrangler.preview.jsonc` files are copied unchanged; no config generator is used.

The standalone project Worker entrypoint is `src/project-worker.ts`; the workspace site Worker entrypoint is `src/project-site-worker.ts`. Root generates the runtime registry under `_output/source/generated/` before passing the entrypoint to platform. Compiled application and capability artifacts are under `_output/compiled/`; site assets are under `_output/site/`; the platform writes standalone Worker packages under `_output/deployment/<project-id>/`. The platform API has no separate registry path because the import is source-relative and fixed.

Preview builds the prospective merge commit without Cloudflare credentials, then validates the artifact in a trusted deployment job before using Development credentials. Closing the PR triggers cleanup for Previews requested on that PR. Production is dispatched manually from main with explicit confirmation and protected environment approval.

Platform CLI config paths follow one rule: config-file arguments are located relative to the caller; relative paths inside the config resolve against that file's directory. Programmatic APIs require absolute paths. Platform never discovers the workspace or infers project identity from the working directory.
