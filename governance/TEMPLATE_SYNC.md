# Legacy template sync

> Legacy template maintenance: this describes synchronization of root-level project/capability template paths. Do not use it to copy or synchronize package application internals; package apps and providers have their own package contracts.

Template-generated repositories are independent. Use the canonical template repository in kit/manifest.json as the source of reusable updates. Port only kit-managed paths through a reviewed maintenance PR; preserve creator-owned project directories and the Production release portfolio. Kit-managed paths include governance, schemas, scripts, starter, the complete project starters under `starter/`, capabilities, platform, src/runtime, Supabase contract, tests, workflows, package and hosting config. Do not overwrite creator-owned `projects/<id>/` folders or blindly copy the whole template.

A project's source/build contract is portable: template updates may improve scaffolding and artifact assembly, but must not require extracted projects to change their source imports or rebuild design.
