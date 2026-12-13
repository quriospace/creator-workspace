# QurioSpace AI architecture decisions and implementation plan

**Status:** Architecture implemented in PR #44; CI, protected Preview verification and operational controls remain  
**Decision date:** 2026-12-13  
**Related work:** [PR #17 — educational AI capability and Idea Garden demo](https://github.com/quriospace/creator-workspace-kit/pull/17); [PR #40 — Workers AI request-strategy experiment](https://github.com/quriospace/creator-workspace-kit/pull/40); [PR #41 — shared project/API security](https://github.com/quriospace/creator-workspace-kit/pull/41); [PR #43 — Preview deployment configuration](https://github.com/quriospace/creator-workspace-kit/pull/43); [PR #44 — AI Inference foundation](https://github.com/quriospace/creator-workspace-kit/pull/44)

This document records the agreed architecture, repository assessment, and smallest coherent implementation plan. It does not authorize merging, releasing, deploying, or changing the implementation in PR #17.

## 1. Accepted architecture

Build on the repository's existing independently versioned capability architecture. Do not create a separate AI platform subsystem, add AI-specific responsibilities to the platform runtime, or introduce generic assistant abstractions.

The guiding principle is:

> The platform manages capabilities, AI Inference manages AI execution, domain capabilities manage specialised behaviour, and projects manage product experiences.

The layers are:

1. **Platform runtime — AI-agnostic.** Owns capability discovery, dependency resolution, lifecycle, service composition and generic request context. Shared facilities such as secrets, environment configuration and generic observability remain platform services. Provider invocation, AI contracts and AI-specific execution do not belong here.
2. **AI Inference — technical capability.** Optional and independently versioned. Owns the canonical AI contract, provider abstraction and trusted provider selection, adapters, request translation, response normalization, shared AI error handling and common inference bounds.
3. **Learning Assistant — domain capability.** Depends on AI Inference. Owns educational workflows, composable instructions, age-appropriate behaviour, learning-specific safety policies, and education-specific validation and response processing.
4. **Projects — product experiences.** Consume domain capability APIs and own their UI and product experience. They do not select providers, import provider SDKs or construct trusted system instructions.

AI Inference must not contain educational assumptions. The architecture must allow future non-educational domain capabilities to use it without adding a generic assistant layer pre-emptively.

## 2. Repository conventions and constraints

The existing repository already supplies the required packaging and composition model:

- Capabilities are opt-in, independently versioned units. They can expose client packages, server services/routes, or both.
- Capabilities declare dependencies through the existing manifest and exact-version pin conventions.
- Projects consume declared capability packages or services, not relative imports into another unit's implementation.
- The platform composes selected capability services and routes. Capability services are initialized from trusted environment bindings and dependency services; request-specific data stays in request handlers.
- Releases use manifests, changelogs, append-only release requests and immutable tags. A runtime currently selects one version per capability ID.
- Preview and Production configuration are separate. Production AI remains disabled unless separately approved.

Therefore, AI Inference should be a normal technical capability, not a platform runtime feature. Learning Assistant should be a normal domain capability depending on it.

Relevant conventions include `AGENTS.md`, `capabilities/README.md`, `governance/PLATFORM_CONTRACT.md`, `governance/SESSION_PLAYBOOK.md` and `governance/TESTING.md`.

## 3. Assessment of existing work

### 3.1 PR #17 — preserve the implementation, correct its boundary

PR #17 already contains substantial educational functionality:

| Area | Existing work | Recommended treatment |
|---|---|---|
| Packaging | `capabilities/ai/`, manifest, package, changelog and registry entry | Preserve the capability/release conventions; split responsibilities before first immutable release |
| Client API | `@creator-workspace/ai` with educational task operations and status | Evolve into the Learning Assistant client API |
| Runtime | Capability routes composed under `/api/capabilities/ai/*` | Reuse existing composition; keep runtime AI-agnostic |
| Provider | Cloudflare Workers AI binding and trusted model configuration | Move invocation behind AI Inference |
| Education | Explain, summarize, practice, tutor and learning levels | Move to Learning Assistant |
| Instructions | Safety, task and level guidance in server constants | Move to composable, versioned Learning Assistant assets |
| Validation | Request/body/input/context/output bounds | Keep common inference bounds in AI Inference and domain-specific validation in Learning Assistant |
| Response processing | Cleanup, duplicate removal, learner-facing checks and bounded retry | Keep education-specific processing in Learning Assistant |
| Conversation | Client-side transcript and bounded text context; no server persistence | Preserve for the current project; do not create a conversation service |
| Privacy | No prompt/response logging or persistence; age-aware instructions | Preserve and test; instructions do not replace access controls |
| Tests | Route, validation, cleanup, retry and regression coverage | Preserve and add inference-contract and domain-boundary tests |
| Release | Append-only capability/project release requests | Reconcile capability IDs, dependency pins and release requests before tags |

The main architectural defect is that the current `ai` capability combines provider invocation with educational tasks, instructions, safety, validation, cleanup and retry. Its public contract is education-specific, while its name implies generic inference.

PR #17 remains open but is marked superseded by PR #44. Its educational implementation and regression tests were selectively migrated into Learning Assistant; do not merge PR #17 unchanged. Keep it as source/history until PR #44 is validated and merged, then close it as superseded.

### 3.2 PR #40 — experiment record, not a production design mandate

PR #40 compared flattened prompts, native role-based Workers AI messages and the AI SDK Workers AI provider. Its documented runs found that flattened prompts repeatedly produced poor/truncated output, while native role-based messages and the AI SDK approach both produced clean terminated outputs in the tested cases. The experiment did not establish a reliable latency winner or a universal winner between the two role-based integrations.

Keep PR #40 as evidence. Do not turn it into a requirement to maintain both integrations.

**Provider selection decision — completed for the first implementation slice:** PR #40's results show that both Native Workers AI role-based messages and the AI SDK path produced clean termination in the tested cases; they do not establish a reliable latency winner or universal quality advantage. Native Workers AI is selected for the initial adapter because it meets the current requirements while avoiding an additional provider SDK and using the existing Cloudflare binding. This is a simplicity/dependency decision, not a performance claim. The flattened prompt strategy is not a production candidate based on PR #40's results. Revisit the choice only when a concrete portability or capability requirement justifies another adapter. PR #44 implements this initial choice behind the provider-neutral contract.

### 3.3 PR #41 and PR #43 — security and Preview dependencies

PR #41 was merged into `main` at `9d3aa02` on 2026-12-13. Its shared Turnstile gate now protects project pages, project APIs and shared capability APIs by default, with explicit project opt-out. Reuse this gate for Learning Assistant routes. PR #41 does not provide rate limiting, usage accounting or AI cost controls.

PR #43 was closed without merging. The merged `main` Preview workflow subsequently completed a successful Preview deployment in GitHub Actions run [#49134600715](https://github.com/quriospace/creator-workspace-kit/actions/runs/49134600715), so PR #43 is no longer a separate sequencing prerequisite. Do not reopen or maintain it unless a new Preview deployment failure demonstrates a remaining issue.

## 4. Responsibility boundaries

### 4.1 Platform runtime

The runtime remains AI-agnostic. It owns:

- capability discovery and registry handling;
- dependency resolution and exact-version selection;
- capability lifecycle and service composition;
- generic request context and routing;
- generic facilities such as environment configuration, secrets access and observability.

It does not own AI message types, model selection, provider adapters, inference execution, prompts or AI-specific retry policies. No runtime changes are expected for the initial architecture unless implementation reveals a concrete missing generic capability-composition contract.

### 4.2 AI Inference technical capability

Create an optional, independently versioned capability with ID `ai-inference`.

It owns:

- one canonical, provider-neutral text-generation request/response contract;
- a small provider interface and one selected adapter;
- provider selection from trusted server configuration;
- translation between the canonical contract and provider-specific request formats;
- normalized text, finish information and usage metadata when available;
- shared AI error categories and error normalization;
- common request validation and inference bounds.

A minimal contract direction is:

```ts
type AIMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type GenerationRequest = {
  messages: AIMessage[];
  options?: {
    temperature?: number;
    maxOutputTokens?: number;
  };
};

type GenerationResult = {
  text: string;
  finishReason?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
};
```

This is a starting point, not a final public API. Provider/model identity may be included in trusted diagnostics or normalized metadata where useful, but callers must not choose arbitrary providers, models, endpoints or credentials. Provider-specific types and SDK dependencies must not leak into consumers.

The first implementation should be server-side and capability-to-capability. Do not expose a generic public inference endpoint merely to make the capability reusable. Domain capabilities should invoke its service through trusted runtime composition.

### 4.3 Learning Assistant domain capability

Create a separately versioned domain capability with ID `learning-assistant`, depending on `ai-inference`.

It owns:

- educational workflows: explain, summarize, practice and tutor;
- learning levels and teaching behaviour;
- composable, versioned instructions;
- age-appropriate behaviour and learning-specific safety policies;
- trusted instruction composition and bounded trusted project customization;
- learning-specific output cleanup, validation and retry;
- a stable client API for learning projects.

Subject variations should initially be expressed through named instruction sets and trusted context within Learning Assistant. Do not create separate Math, Science, History or other subject capabilities without a distinct reusable workflow or functionality requirement.

Instructions define behaviour, pedagogy and policy; they are not a complete subject-knowledge store. Use trusted supplied context where a project has relevant content. Retrieval or other knowledge infrastructure should be considered only when a real content requirement justifies it.

Never accept arbitrary browser/client-supplied system instructions or allow learner input to override trusted policy.

### 4.4 Projects

Projects consume Learning Assistant through its supported client API. They own the product UI, interaction flow and transient presentation state.

Idea Garden is the first migration target. It should not import AI Inference directly, choose a provider, construct system instructions or depend on provider-specific response formats.

## 5. Security and operational controls

Treat security and operational controls as foundational, not post-launch enhancements.

- Reuse the shared project/capability API Turnstile gate now available in `main` from merged PR #41. Turnstile is bot protection, not user identity or authorization.
- Authentication/bot checks are not rate limits. Add per-session and/or per-IP request limits appropriate to the Preview access model.
- Add aggregate usage tracking and cost safeguards, including bounded output tokens and a kill switch. Define what happens when limits are reached.
- Keep provider credentials and model configuration in trusted server environment bindings.
- Do not log prompts, conversation content or sensitive provider payloads. Keep diagnostics to safe metadata and normalized error categories.
- Keep Production AI disabled until separately reviewed and explicitly approved.
- Request-size limits remain necessary but are not abuse prevention or spend controls.

The current implementation has no complete rate-limit, usage-accounting or aggregate cost-control solution. Those controls must be designed and tested before broad Preview access or Production enablement.

## 6. Smallest coherent implementation sequence

### Stage 0 — Decisions and prerequisites

- [x] Confirm the three-layer architecture and project-consumer boundary.
- [x] Confirm AI Inference is an optional, independently versioned technical capability.
- [x] Confirm Learning Assistant is the domain capability and subject variation starts with instructions/context.
- [x] Keep the platform runtime AI-agnostic.
- [x] Decide not to maintain both PR #40 integrations by default.
- [x] Preserve PR #40 as an experiment record.
- [x] Complete the focused provider comparison and select Native Workers AI role-based messages as the simplest initial adapter (PR #44).
- [x] Start implementation on a fresh branch based on current `main`, without stacking on PR #17 or PR #41.
- [x] Reconcile the AI Inference implementation branch with current `main` after PR #41 merged.
- [x] Confirm the merged shared security gate and successful Preview deployment workflow; PR #43 was closed without merging.

### Stage 1 — Minimal AI Inference foundation

- [x] Add the isolated `ai-inference` capability manifest, server service, package metadata and documentation (PR #44).
- [x] Define canonical messages, generation request/result and normalized error contracts (PR #44).
- [x] Implement one Native Workers AI adapter behind a small provider interface (PR #44).
- [x] Keep model selection in trusted server configuration; callers cannot select providers or models (PR #44).
- [x] Author deterministic contract tests using a fake provider (PR #44); CI execution remains pending.
- [x] Keep AI-specific contracts and provider execution inside the capability; no platform runtime or project-client changes are made (PR #44).
- [x] Register AI Inference in `capabilities/index.json` and wire its focused contract tests into standard workspace CI (PR #44).
- [x] Add the required append-only `capability-ai-inference-v0.1.0.json` release request. The immutable tag is created only if PR #44 is merged; no project consumes the capability yet.
- [x] AI Inference contract tests and Learning Assistant educational regression tests pass in CI run #49137625608.
- [x] Workspace validation and independent Idea Garden build pass in CI run #49137625608.
- [x] Add Learning Assistant as the first exact-pinned consumer; its manifest dependency causes AI Inference to be included in Preview's capability closure.
- [x] Preview Worker build and browser tests pass in CI run #49137625608.
- [ ] Verify protected Preview UI behaviour through a real Turnstile session after an explicitly requested deployment.

### Stage 2 — Extract Learning Assistant

- [x] Restructure the existing educational implementation into `learning-assistant` (PR #44).
- [x] Declare its exact-version dependency on `ai-inference@0.1.0` (PR #44).
- [x] Move educational workflows, learning levels, safety policies and response validation into this capability.
- [x] Move safety, task, level, response and retry instructions into versioned composable assets and test their composition.
- [x] Preserve current educational behaviour, cleanup and bounded retry through migrated regression tests.
- [x] Keep subject differences as instruction/context variants; do not add subject capabilities.
- [x] Update registry entries, manifests, package names, changelogs and documentation consistently.

### Stage 3 — Security and operational readiness

- [x] Merge and make the shared Turnstile API access gate available in `main` (PR #41).
- [x] Wire Learning Assistant routes through the shared capability API composition protected by the PR #41 Turnstile gate by default.
- [ ] Verify the protected route in deployed Preview through the project UI.
- [ ] Add and test rate limits, usage tracking, aggregate cost controls and a kill switch.
- [ ] Verify secrets, model configuration and safe diagnostic logging.
- [ ] Keep Production AI disabled.
- [ ] Verify live inference against a protected Preview after the Preview workflow prerequisites are resolved.

### Stage 4 — Migrate one project and release

- [ ] Migrate Idea Garden to the Learning Assistant client API.
- [ ] Confirm the project has no direct AI Inference/provider dependency.
- [ ] Verify capability dependency closure and exact-version pins.
- [ ] Run relevant workspace, backend, browser, capability and release validations.
- [ ] Inspect assembled artifacts to ensure provider code and secrets are not exposed in client assets.
- [ ] Add the Learning Assistant and Idea Garden append-only release requests after consumer integration is validated. AI Inference's required `v0.1.0` request is already in PR #44.
- [ ] Update project progress, changelogs, PR description and this checklist with actual results.
- [ ] Do not merge or deploy without explicit approval.

## 7. Explicitly deferred

Do not include these in the initial implementation without a concrete consumer requirement:

- a generic assistant, agent or workflow abstraction;
- multiple production provider adapters;
- subject-specific capabilities;
- streaming and multimodal generation;
- tool calling and agent orchestration;
- server-side conversation persistence, memory or retrieval;
- provider failover, load balancing or automatic model routing;
- remote prompt registry/editor or tenant-managed prompt authoring;
- a broad evaluation platform;
- a second product built only to demonstrate provider neutrality.

## 8. Decision summary

| Decision | Agreed direction |
|---|---|
| Platform runtime | AI-agnostic; no AI execution or provider logic |
| AI Inference | Optional, independently versioned technical capability |
| Learning Assistant | Domain capability depending on AI Inference |
| Domain knowledge | Instructions and trusted context initially; no subject-specific capabilities by default |
| Other domains | Supported through AI Inference without educational assumptions or generic assistant abstractions |
| Provider integration | Native Workers AI role-based messages is the initial adapter; revisit only for a concrete requirement |
| Runtime changes | None expected for the initial implementation |
| Security | Authentication/bot protection, rate limits, usage tracking and cost controls are foundational |
| Delivery | Incremental extraction from PR #17; migrate Idea Garden as the first consumer |
| PR #40 | Retain as experiment evidence, not a production dependency |

## 9. Completion criteria

The initial architecture is complete when:

1. The platform runtime remains free of AI-specific execution and provider contracts.
2. AI Inference is optional, independently versioned and exposes one canonical provider-neutral contract.
3. Exactly one initial provider integration is maintained behind a small adapter boundary.
4. Learning Assistant owns educational workflows, trusted instructions, age-appropriate behaviour, domain safety and education-specific validation.
5. Idea Garden consumes Learning Assistant without provider-specific knowledge.
6. Another non-educational domain can use AI Inference without educational assumptions or a generic assistant abstraction.
7. Shared security, rate limits, usage tracking and cost safeguards are tested for the Preview access model.
8. Tests, release metadata, dependency pins and project artifacts follow repository conventions.

Passing tests or receiving text from a model alone does not establish completion. Provider isolation, safe configuration, operational controls, consumer boundaries and release correctness must also be verified.
