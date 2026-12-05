# Re-architecture plan: composable projects and capabilities

## Architecture and ownership

- [x] Projects are independent, portable applications with project-owned UI, build and optional API.
- [x] Capabilities are opt-in, versioned packages and server modules.
- [x] The platform composes built artifacts into one runtime.
- [x] Home is an ordinary project with the same lifecycle and portfolio selection as every other project.
- [x] Runtime root convenience redirect is the only Home-specific platform behaviour.
- [x] Preview/Production pass an explicit build type through the shared project API/client contract.

## Build pipeline

- [x] Preview and Production prepare their selected project sources independently.
- [x] Both feed normalized generated `_src/` into one common project build and site-assembly pipeline.
- [x] Project build artifacts are written to `_build/`; the assembled site is written to `_site/`.
- [x] The assembler consumes project artifacts only and never compiles project source.
- [x] Project catalogue is generated from selected project manifests and consumed by Home's own API.
- [x] Project server bundles remain private and are excluded from static assets.

## Data and privacy boundary

- [x] Remove the separate creator-profile/synthetic-profile build path.
- [x] Home API returns hard-coded sample content identically in Preview and Production for now.
- [ ] Integrate consumer-specific data sources through Supabase accounts in a separate change.
- [ ] Review privacy and data-access boundaries at the Supabase layer in that follow-up.

## Validation and operational follow-through

- [x] Unit and browser coverage for build-type propagation, Home API, root redirect and project catalogue.
- [x] Validate both build types through the shared pipeline.
- [ ] Verify hosted PR Preview against the prospective merge artifact.
- [ ] Verify the first Production deployment after merge and release-tag creation.
