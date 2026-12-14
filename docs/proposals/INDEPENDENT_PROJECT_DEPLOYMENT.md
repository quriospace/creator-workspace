# Independent project deployment

**Status:** Proposal

## Intent

Give each project an independent deployment lifecycle rather than serving every project through one shared application Worker.

A project should be buildable and deployable without changing another project's runtime, release, or availability. Deployment ownership should follow project boundaries.

## Target model

Each project configured for deployment has one stable Production Worker and isolated Preview identities for its pull requests.

For Idea Garden, the intended hostnames are:

- Production: `ideagarden.quriospace.workers.dev`
- Pull request 1 Preview: `pr1-ideagarden.quriospace.workers.dev`
- Pull request 2 Preview: `pr2-ideagarden.quriospace.workers.dev`

The convention generalizes to other project IDs. A project's Production Worker remains stable. Each pull request has its own stable Preview URL; new commits to that pull request update the same Preview URL rather than creating a new public hostname for every commit.

## Lifecycle

- A pull request Preview is built from that project's source and the exact dependencies required by that project.
- Different pull requests for the same project remain isolated from one another.
- Closing a pull request removes its Preview identity and associated temporary resources.
- Production changes are initiated through the protected release process for that project.
- A project's Production release does not change another project's Worker.
- Each environment has its own bindings, variables, secrets, and data resources. Preview does not receive Production credentials or Production data access.
- A deployment records the source commit and immutable artifact/version identity so a known-good Production release can be restored.

## Scope of the intended implementation

The intended outcome is a complete independent-deployment capability for the projects covered by the repository, not a one-project proof of concept. The implementation should address project build selection, Worker identity, Preview URL allocation and updates, Production release, environment isolation, Preview cleanup, deployment observability, and rollback as one coherent capability.

The implementation should preserve the existing project source and dependency model unless a specific deployment requirement demonstrates that a change is necessary. It should not require a separate named Worker for every pull request.

## Design questions

- How project deployment eligibility and Worker names are declared.
- How the current project build outputs are assembled into project-specific Worker artifacts.
- How stable Preview aliases are created, updated, and removed using the selected Cloudflare APIs.
- How Preview and Production resources are provisioned and access-controlled.
- How production approval, artifact promotion, rollback, and deployment history are represented.
- How the existing workspace runtime is treated during and after adoption.

These are design decisions for the implementation, not assumptions about current provider behaviour.
