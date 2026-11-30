# Template updates and contributions

## Source of truth

The canonical template repository is the `template_repository` value in the consumer's `kit/manifest.json`. A repository created with GitHub's **Use this template** feature is an independent repository, not an automatically synchronized fork. New template releases do not flow into repositories already created from it.

After creating a consumer repository, replace the manifest's `template_repository` placeholder with the canonical template's `OWNER/REPOSITORY`. The consumer repository records its baseline in `kit/manifest.json`:
- canonical template repository
- template version
- last synchronized template commit
- managed paths

## Bring template improvements into a consumer repository

1. Check the consumer's `kit/manifest.json` and identify the last synchronized commit/tag.
2. Compare that baseline with the desired canonical template release.
3. Create a `maintenance/sync-kit-<version>` branch in the consumer repository.
4. Port only changes under the manifest's managed paths.
5. Preserve creator-owned project folders, portfolio selections, assets and personal configuration unless the change explicitly migrates them.
6. Run workspace validation and Playwright tests, then open one PR.
7. After merge, update the manifest's version and synchronized commit.

Do not blindly copy the whole template over a working creator repository.

## Contribute a generic improvement back to the template

1. Make the improvement in a consumer repository first and verify it is reusable.
2. Remove creator-specific names, content, secrets, project data and environment values.
3. Identify the minimal generic files that should become part of the kit.
4. Create a contribution branch in the canonical template repository (or a fork if the contributor does not have write access).
5. Port only those generic changes, add/update tests and documentation, and open a PR against the canonical template's `main`.
6. After the template PR is merged and released, other consumer repositories can sync that release through the process above.

A template-generated repository cannot automatically send changes upstream. The contribution step is an intentional review boundary so one creator's custom project does not accidentally become part of the shared template.

## Keep the boundary clear

- **Kit-managed:** agent instructions, governance, schemas, scripts, CI, Playwright setup, starter templates, shared backend contract and hosting config.
- **Creator-owned:** `projects/<id>/`, `portfolio/portfolio.json`, personal preferences, project assets and project-specific data.
- **Shared utilities:** `shared/`; promote a utility into the kit only when it is generic and documented.

Prefer a small number of coherent template releases over frequent partial syncs.
