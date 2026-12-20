# Legacy workspace versions and releases

> Legacy release lifecycle: this document covers `projects/`, `capabilities/`, immutable project/capability tags and the root portfolio. Package application versions and deployment contracts are managed through their application package manifests; do not apply these legacy release mechanics to new package apps.

Projects and capabilities use MAJOR.MINOR.PATCH and the same release lifecycle: update the unit manifest and CHANGELOG, add one append-only release request, merge the reviewed PR, then let automation create an immutable tag.

| Unit | Manifest | Release request | Immutable tag |
| --- | --- | --- | --- |
| Project | `projects/<id>/project.json` | `releases/requests/<id>-v<version>.json` | `project/<id>/v<version>` |
| Capability | `capabilities/<id>/capability.json` | `releases/requests/capability-<id>-v<version>.json` | `capability/<id>/v<version>` |

Project and capability manifests pin direct capability dependencies by ID, version and exact tag. Capabilities may depend on other capabilities; the build resolves their transitive closure. Production retrieves each selected project's source from its immutable project tag and every required capability from its immutable capability tag. Preview uses the prospective PR merge source but applies the same version-pin checks.

A single runtime currently permits only one selected version per capability ID. If selected projects require conflicting versions of the same capability, validation fails; it never silently substitutes a version. Supporting side-by-side versions would require namespaced runtime identities and route/service isolation.

## Release approval and automation boundary

A release request in a pull request is a proposal, not a release. PR validation checks newly added request files against the current project/capability manifest and, for public project releases, the exact portfolio selection. The PR validation workflow has read-only repository contents permission and does not create or push release tags.

Existing JSON request files are immutable once they exist on the base branch. Modifications, deletions and renames fail PR validation. The post-merge tag script independently enforces the same append-only rule and processes additions only. The **Create release tags** workflow creates tags automatically after a merged PR to `main`, but only after checking the latest successful **PR validation** check for the exact merged PR HEAD. It can also be manually dispatched from the default branch with a merged PR number to retry that PR. The same exact-head validation and main-ancestry checks apply; if that PR introduced no new release requests, the script succeeds as a no-op, and existing immutable tags are never moved. See [GitHub workflow operations](GITHUB_WORKFLOW.md) for the complete trigger and permission boundaries.

Merge is the human approval boundary. Tag creation and Production publication happen after merge, never while a release is merely proposed in a PR.

Never edit, reuse or move a merged release request or tag. Corrections require a new patch version. A project extracted to another repository retains its source/build contract; its capability packages must be published or otherwise made resolvable there.

## Portfolio

Production selection is maintained in `releases/portfolio.json` alongside release requests. It pins the exact project versions and tags to publish. The build emits a derived public catalogue at `_site/portfolio/portfolio.json`; edit the source selection, never the generated artifact.
