# Platform runtime

The platform owns provider-neutral API contracts and runtime composition. Cloudflare-specific bindings stay in `src/worker.ts` and Wrangler configuration.

Each project builds itself from its own repository root. Its build emits static UI, a project manifest and an optional self-contained `server.js` module. The workspace assembler consumes those artifacts; it does not compile project source or import project source files. The same project build command and artifact contract apply inside and outside this workspace.

The runtime registry is generated from compiled project artifacts and capability manifests. Project routes use `/api/projects/<id>/*`; capability routes use `/api/capabilities/<id>/*`; platform routes use `/api/platform/*`. The platform reserves `/api/platform/health` and `/api/projects/<id>/health`.
