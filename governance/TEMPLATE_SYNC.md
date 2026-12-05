# Template sync

Template-generated repositories are independent. Use the canonical template repository in kit/manifest.json as the source of reusable updates. Port only kit-managed paths through a reviewed maintenance PR; preserve creator-owned project directories, portfolio and personal configuration. Kit-managed paths include governance, schemas, scripts, starter, the complete project starters under `starter/`, root assets, capabilities, platform, src/runtime, Supabase contract, tests, workflows, package and hosting config. Do not overwrite creator-owned `projects/<id>/` folders or blindly copy the whole template.

A project's source/build contract is portable: template updates may improve scaffolding and artifact assembly, but must not require extracted projects to change their source imports or rebuild design.
