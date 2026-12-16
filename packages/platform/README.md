# @creator-workspace/platform

Private, unpublished package owning standalone Worker artifact assembly, artifact preflight/validation, Wrangler deployment, and Preview cleanup.

## Responsibility boundary

The root workspace owns project discovery and selection, pinned capability resolution/compilation, project source preparation, application builds, and generation of the one-project runtime registry. It passes the prepared project artifact, project source config directory, Worker entrypoint, output directory, project ID, build type, working directory, and protected paths as explicit inputs.

The Worker entrypoint imports the generated runtime registry from its fixed source-relative location. The root must generate that file before calling the platform builder; there is deliberately no unused registry-path parameter in the platform API. Platform bundles the supplied Worker entrypoint and does not generate or inspect workspace registry state.

Platform owns the complete deployment lifecycle after those inputs exist: source artifact tree preflight, Worker bundle assembly, trusted packaged-artifact validation, Wrangler invocation, credential/environment checks, and Preview deletion. It does not discover the workspace, infer project identity from a directory, import root scripts/project files, or execute root scripts.

## Public interfaces

- `@creator-workspace/platform/deployment/preview`
- `@creator-workspace/platform/deployment/production`
- `platform:build:worker:preview --config <json>`
- `platform:build:worker:production --config <json>`
- `platform:validate:worker:artifact --config <json>`
- `platform:deploy:worker:preview --config <json>`
- `platform:deploy:worker:production --config <json>`
- `platform:delete:worker:preview --config <json>`

## Path contract

Programmatic API calls must supply absolute filesystem paths for every path-valued property, including each entry in `protectedPaths`. Relative paths are rejected; the API never resolves them against `process.cwd()`.

CLI commands accept a config file path after `--config`. The config file itself is located relative to the invoking process when a relative config-file argument is supplied. Every relative path value inside that JSON file, including `protectedPaths`, is resolved against the directory containing the config file. Absolute path values remain absolute. CLI parsing resolves those values before calling the same implementation used by the programmatic API.

Worker build config requires `projectId`, `buildType`, `projectArtifactDir`, `projectSourceDir`, `workerEntryPoint`, `workingDirectory`, `outputDir`, and a non-empty `protectedPaths` array. Deploy/delete config requires `projectId`, `buildType`, `workingDirectory`, and `wranglerConfigPath`. Artifact validation requires `projectId`, `buildType`, and `artifactDir`.

## Safety

The builder validates the complete project artifact tree before modifying output. It rejects symlinks, special filesystem entries, unsupported file types, credential files, and recognizable embedded credential material. It validates the output path before cleanup and requires a project-specific child of the supplied workspace root. It refuses filesystem roots, paths outside the workspace, workspace/source roots, symlinked ancestors, and paths overlapping the explicit protected-path list or the project artifact/source directories and Worker entrypoint. The output is the canonical `_output/deployment/<project-id>` directory. Root keeps prepared sources, compiled project artifacts and site output in sibling `_output/source`, `_output/compiled` and `_output/site` directories; the platform builder may clean only its dedicated project deployment child.

Project Wrangler configs remain checked in and are copied unchanged. No config generator is used. Production requires main and explicit confirmation; GitHub environment protection remains authoritative. The package remains private and unpublished pending distribution/provenance policy.
