# Versions and releases

Projects and capabilities use MAJOR.MINOR.PATCH and the same release lifecycle: update the unit manifest and CHANGELOG, add one append-only release request, merge the reviewed PR, then let automation create an immutable tag.

| Unit | Manifest | Release request | Immutable tag |
| --- | --- | --- | --- |
| Project | `projects/<id>/project.json` | `releases/requests/<id>-v<version>.json` | `project/<id>/v<version>` |
| Capability | `capabilities/<id>/capability.json` | `releases/requests/capability-<id>-v<version>.json` | `capability/<id>/v<version>` |

Project and capability manifests pin direct capability dependencies by ID, version and exact tag. Capabilities may depend on other capabilities; the build resolves their transitive closure. Production retrieves each selected project's source from its immutable project tag and every required capability from its immutable capability tag. Preview uses the prospective PR merge source but applies the same version-pin checks.

Each capability is built independently into `_build/capabilities/<id>/`. Server entry points are bundled as private runtime modules; client packages are staged as local package dependencies for project builds. Projects are built independently into `_build/projects/<id>/`. The shared assembler then creates the runtime and site artifacts.

A single runtime currently permits only one selected version per capability ID. If selected projects require conflicting versions of the same capability, validation fails; it never silently substitutes a version. Supporting side-by-side versions would require namespaced runtime identities and route/service isolation.

Never edit, reuse or move a merged release request or tag. Corrections require a new patch version. A project extracted to another repository retains its source/build contract; its capability packages must be published or otherwise made resolvable there.


Production selection is maintained in `releases/portfolio.json` alongside release requests. It pins the exact project versions and tags to publish. The build emits a derived public catalogue at `_site/portfolio/portfolio.json`; edit the source selection, never the generated artifact.
