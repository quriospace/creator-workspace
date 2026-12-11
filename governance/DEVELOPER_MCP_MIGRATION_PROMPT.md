# Developer Session Brief: Build Kit's Generic MCP Runtime and Migrate Existing Projects

## Mission

Implement Kit's generic MCP infrastructure and migrate the existing projects to expose their existing server-side capabilities through MCP.

This is a platform-contract and project-migration task, not a product-feature task. Do not introduce any new project business API, business operation, reusable capability, or browser-execution feature. Preserve existing project behavior while changing how AI clients discover and invoke it.

Before coding, inspect the current repository, this document, `governance/PLATFORM_CONTRACT.md`, `governance/PROJECT_WORKFLOW.md`, `governance/VERSIONING.md`, `governance/SESSION_PLAYBOOK.md`, project manifests and server modules, capability manifests, build/assembly scripts, tests, and all open PRs. In particular, reconcile the state and contents of PR #16 and PR #27; do not assume either should be merged as-is.

## Architectural model

### Projects are portable, independently versioned application units

A project owns:
- Its UI, domain logic, data access, server implementation, dependencies, tests, build scripts and project documentation.
- The definition of which of its existing operations it exposes to AI clients.
- The execution of those operations.
- Its own release/version history.

A project must remain independently buildable and extractable from this workspace. It may depend on generic Kit capabilities through the existing explicit, versioned capability dependency mechanism. It must not depend on another project or on Kit's private implementation files.

A project release must contain its own server-side tool definitions and handlers in its portable build artifact. The workspace assembler consumes project artifacts; it must not compile project source or move project business logic into Kit.

### Kit is generic execution and MCP infrastructure

Kit owns:
- The generic project/server module contract.
- MCP transport and protocol handling.
- Loading and aggregating tools from the selected project artifacts and their declared Kit capability dependencies.
- Project-aware routing, logical isolation, authorization, input validation and execution context.
- Generic reusable capabilities already belonging to Kit and their version/dependency resolution.
- Hosting/runtime integration needed to execute the assembled artifacts.

Kit does not own:
- Project business logic, project-specific API definitions or project data.
- Project instructions, prompts or domain documentation that already belong in the project's Git repository.
- A project registry of hand-maintained business operations.
- Browser session lifecycle or browser-operation implementations.

One deployed Kit Worker may host multiple selected project artifacts, but the runtime must preserve project boundaries: a tool is attributable to its owning project, receives only its authorized project context/dependencies, and cannot invoke another project's implementation or access its data merely because both are composed into the same Worker.

### ChatGPT is the planner and orchestrator

ChatGPT connects to the Kit MCP endpoint, discovers the selected project's available tools, consults that project's source documentation through GitHub when needed, chooses operations, evaluates results and decides subsequent actions.

Do not encode task workflows, sequencing policies or project-specific agent behavior into Kit.

## Existing repository facts to preserve

The current repository already establishes important foundations:
- Each project owns `projects/<id>/project.json`, package manifest, source, tests, build command and optional `server/index.ts`.
- Projects build independently and emit portable `dist/` artifacts, including optional self-contained `dist/server.js`.
- The assembler consumes built artifacts and creates one deployable Worker; it does not compile project source.
- Project and capability releases use immutable semantic-version tags.
- Projects declare exact version pins to reusable Kit capabilities.
- The runtime composes project modules and capability modules, and project request contexts receive only the services for declared capability dependencies.
- Preview builds the prospective PR merge source; Production resolves immutable project and capability releases.

Relevant existing implementation includes:
- `platform/runtime/contracts.ts`
- `platform/runtime/compose.ts`
- `platform/runtime/router.ts`
- `scripts/build-project.mjs`
- `scripts/generate-runtime-registry.mjs`
- `src/worker.ts`
- `projects/home/server/index.ts`
- `projects/idea-garden/server/index.ts`
- `projects/*/server/contract.ts`
- `governance/PLATFORM_CONTRACT.md`
- `governance/PROJECT_WORKFLOW.md`
- `governance/VERSIONING.md`

Verify these against the current branch before relying on this brief; do not blindly follow stale paths or assumptions.

## API-to-MCP migration policy

The goal is to make MCP the primary AI-facing interface for project capabilities while keeping execution inside the owning project's versioned server artifact.

1. Inventory every existing project server route and every existing project operation. Record its owner, input, output, side effects, authorization, consumers and tests.
2. Expose the existing operations through project-owned MCP tool definitions and handlers. Preserve their semantics, validation, authorization, errors and side effects.
3. Do not create new operations simply to make the MCP interface look more complete. Do not add a new project API, reusable capability or browser capability in this task.
4. Avoid an internal HTTP loopback from Kit MCP into a project's REST route when the handler can be invoked directly through a shared project-owned operation. Do not duplicate business logic between MCP and REST adapters.
5. Decide route-by-route whether existing REST surfaces remain temporarily as compatibility adapters, or can be retired because there are no consumers. Do not remove a route until its consumers and external contracts have been checked. If retained, make REST and MCP call the same project-owned implementation.
6. Do not assume every existing HTTP route should become a public MCP tool. Health checks, static delivery, webhooks, browser-facing endpoints and transport-specific routes may remain HTTP-only. Document the rationale for each.
7. Do not add speculative APIs, new project features, or new Kit capabilities. If a required behavior does not exist today, identify it as a blocker or future proposal rather than implementing it.

## Contract and implementation expectations

Design the smallest generic contract that fits actual existing projects and capabilities. Do not invent a second automation DSL or project-specific execution language.

The project module contract should support, as needed by inspected use cases:
- Stable tool identity and project ownership.
- Human-readable tool name/description.
- A standards-compliant JSON input schema.
- A project-owned handler receiving a typed, request-scoped context.
- Structured tool results and explicit errors.
- Access to only the Kit capabilities pinned by that project.
- A way to preserve project-level authorization and caller identity.

The MCP adapter should expose project tools as discoverable MCP tools, use the declared schemas, dispatch to the owning project module, and return structured results without leaking another project's context.

Do not make projects depend on MCP SDK implementation types unless the inspection demonstrates that doing so is necessary and compatible with the portability goal. Prefer a protocol-neutral project tool contract with an MCP adapter in Kit, consistent with the existing runtime's provider-neutral design.

Avoid collisions between tool names across projects. Scope discovery and invocation to an explicitly selected/authorized project where possible. If the MCP protocol surface requires namespacing, choose a deterministic scheme and document it; do not silently rename or ambiguously merge tools.

## Isolation and security requirements

- A project's tool must execute with that project's identity and only its declared capability dependencies.
- Do not trust project-provided manifests to grant permissions or select arbitrary Worker bindings/secrets.
- Keep secrets in trusted runtime configuration and expose only the minimum required to the project handler.
- Validate tool input against its schema and enforce authorization at execution time, not only during discovery.
- Ensure one project cannot call another project's handlers by guessing a tool name or project ID.
- Keep request-specific state out of isolate-cached composition/service factories.
- Preserve existing Preview/Production separation and trusted deployment configuration.
- Do not introduce arbitrary dynamic code loading or runtime fetching of project source. Use the existing immutable build-artifact pipeline.

## Project migration

Migrate all currently registered projects that have server functionality. Inspect projects with no server routes too; do not invent tools for them.

For every migrated project:
- Keep its business logic in that project's source.
- Include its tool definitions and handlers in the project's self-contained versioned server artifact.
- Keep the project independently buildable and testable.
- Declare only existing Kit capability dependencies actually required.
- Add tests for tool discovery, valid/invalid inputs, authorization boundaries, result/error behavior and project isolation.
- Update that project's documentation and release metadata only if required by the existing release process. Do not create a release version solely to make this migration unless repository release policy requires it.

Verify extraction portability conceptually and through available build checks: the project artifact should remain consumable by Kit's generic runtime without importing project source from the workspace.

## Runtime and validation

Implement the generic MCP transport in the existing Kit Worker/runtime, following repository conventions. Do not create a second public Kit server or project-specific MCP server deployment.

Test at minimum:
- MCP initialize/handshake and tool discovery.
- Tool discovery scoped to the correct project.
- Tool calls dispatch to the correct compiled project module.
- Existing operation behavior remains unchanged.
- Invalid input and unauthorized calls fail safely.
- Project A cannot invoke Project B's tools or access Project B's dependencies.
- Capability dependency injection remains version-pinned and project-scoped.
- Preview and Production configuration remain separate.
- REST compatibility routes, if retained, and MCP tools share implementation rather than diverging.
- All projects still build independently and the assembled Worker builds successfully.

Use existing GitHub Actions checks and Preview workflow. Never claim a test passed without a corresponding run/result. Do not acquire external browser sessions or perform live browser operations as part of this task.

## Explicit non-goals

- No browser session manager, Browser Run API, browser Durable Object, browser-operation engine or browser tool implementation in Kit.
- No new project business APIs, project capabilities or product features.
- No project documentation/prompt registry in Kit; project guidance remains in each project's repository.
- No separate per-project deployed MCP server requirement.
- No workflow/task orchestration engine inside Kit.
- No migration of project business logic into the platform.
- No broad refactor unrelated to the generic MCP contract and existing-project migration.

## Required working method

1. Inspect repository state, relevant PRs, current contracts and all project APIs before changing code.
2. Write a concise implementation checklist and identify any unresolved contract questions before broad changes.
3. Work on a dedicated task branch; never commit directly to `main`.
4. Implement a complete, focused migration without expanding scope.
5. Update relevant platform/project documentation and this task's progress notes.
6. Run available checks and inspect GitHub Actions results.
7. Make one consolidated commit for this task by default.
8. Open/update one PR with an accurate title, description and checklist. Do not merge without explicit user approval.

## Definition of done

- Kit exposes a generic MCP interface for project-owned tools.
- Existing project operations are migrated without adding new business APIs or capabilities.
- Project handlers remain inside their owning project's independently versioned build artifacts.
- Projects remain independently buildable/extractable with explicit Kit capability dependencies.
- Kit provides protocol, discovery, routing, security and execution infrastructure only.
- Project isolation and compatibility behavior are tested.
- Documentation, PR description, validation results and remaining limitations are accurate and current.
