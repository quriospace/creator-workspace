# Release requests

Add one new JSON file per release. New requests should identify the release kind explicitly. For backward compatibility, older project requests without a `kind` field are interpreted as project requests; capability requests must declare `kind: capability`. A request in a pull request is only a proposal: PR validation checks it, but does not create a tag. The immutable tag is created only after the PR is merged and a successful validation run is triggered by a push to `main`.

## Project release

Name the request `<project-id>-v<version>.json`:

```json
{
  "kind": "project",
  "project_id": "sample-project",
  "version": "1.0.0",
  "publish": true
}
```

A project release updates `projects/<id>/project.json` and `CHANGELOG.md`. If `publish` is true, the same reviewed PR must select the exact tag in `releases/portfolio.json`.

## Capability release

Name the request `capability-<capability-id>-v<version>.json`:

```json
{
  "kind": "capability",
  "capability_id": "clock",
  "version": "1.0.0"
}
```

A capability release updates `capabilities/<id>/capability.json`, its package version (if present) and `CHANGELOG.md`.

When merged to main, automation creates immutable tags:

- `project/<id>/v<version>`
- `capability/<id>/v<version>`

Production resolves project source from the portfolio's project tags, then resolves every transitive capability dependency from the exact tags pinned in those project/capability manifests. Preview uses the prospective PR merge source while enforcing the same pin contract.

Never edit, rename or delete an existing release request, and never reuse or move a version tag. Corrections require a new patch version.
