# QurioSpace AI architecture plan

**Status:** Architecture proposal and implementation checklist  
**Assessment date:** 2026-12-13  
**Related work:** [PR #17 — educational AI capability and Idea Garden demo](https://github.com/quriospace/creator-workspace-kit/pull/17); [PR #40 — Workers AI request-strategy experiment](https://github.com/quriospace/creator-workspace-kit/pull/40)

This document records the current implementation, recommended target boundaries, and staged work. It is a planning artifact: it does not merge, release, deploy, or authorize implementation changes to PR #17.

## 1. Executive decision

Build on the repository's existing **versioned capability architecture**. Do not create a separate, monolithic AI platform or replace the workspace runtime.

The durable direction is:

1. A small, provider-neutral **AI inference capability** owns the canonical request/response contract, provider selection, common validation/error normalization, and provider adapters.
2. A domain capability such as **education assistant** owns educational tasks, learner-level behaviour, safety policy, instruction composition, and education-specific output processing.
3. Projects consume the domain capability's stable client API. They do not choose providers, build prompts, import SDKs, or know provider-specific message formats.
4. The AI inference capability may be consumed directly by another trusted domain capability when there is a real use case; ordinary projects should prefer a domain capability that supplies the appropriate policy and behaviour.

This separates reusable infrastructure from the educational behaviour already implemented, while using the existing capability dependency and release model. The AI inference layer is a reusable capability, not a new top-level platform subsystem.

**Recommendation for PR #17:** Do not abandon it or restart from main at this stage. Preserve its working educational behaviour, tests, Idea Garden integration and release safeguards. Reshape its capability boundary before the first immutable release. PR #40 remains the experiment record and is not an implementation dependency.

## 2. Repository constraints and conventions

The plan follows the current repository contracts:

- Projects are independent applications. They own UI, domain logic, dependencies, tests and build commands.
- Capabilities are opt-in, independently versioned packages/server modules. They may depend on other capabilities and are selected through exact version pins.
- Projects consume declared capability packages or server services, never relative imports into another unit's implementation.
- The platform owns provider-neutral runtime contracts and composition. Cloudflare is the current hosting adapter, not the application-facing AI contract.
- Capability services are composed once per Worker isolate from trusted bindings and dependency services. Request-specific data belongs in route handlers.
- Releases require manifests, changelogs, append-only release requests and immutable tags. A runtime currently selects one version per capability ID.
- Preview and Production use separate trusted configuration. Production AI remains disabled unless explicitly approved.

Relevant conventions: AGENTS.md, capabilities/README.md, governance/PLATFORM_CONTRACT.md, governance/SESSION_PLAYBOOK.md, and governance/TESTING.md.

## 3. Current implementation assessment

### 3.1 Already covered by PR #17

| Area | Existing implementation | Assessment |
|---|---|---|
| Capability packaging | capabilities/ai/, manifest, package, changelog and registry entry | Keep the capability/release pattern |
| Client boundary | @creator-workspace/ai exposes generate() and status() | Good project-consumption boundary; domain-specific API |
| Runtime integration | Capability routes are composed under /api/capabilities/ai/* | Reuse existing runtime composition |
| Provider | Cloudflare Workers AI binding and trusted model configuration | Works, but provider-specific |
| Educational behaviour | explain, summarize, practice and tutor tasks; learning levels | Domain behaviour, not generic inference infrastructure |
| Instructions | Safety, task and level guidance in server constants | Move out of implementation code and compose explicitly |
| Request handling | JSON/type checks, body/input/context limits and output limits | Preserve; decide which limits belong in the shared layer |
| Response handling | Cleanup, duplicate removal, learner-facing checks and one retry | Preserve as education-specific processing unless a rule is genuinely provider-neutral |
| Conversation | Client-side transcript, bounded text context, no server persistence | Adequate for current demo; not a general conversation service |
| Privacy and safety | No prompt/response logging or persistence; age-aware instructions | Preserve and test; prompts are not a substitute for access controls |
| Tests | Capability route, validation, cleanup, retry and regression tests | Preserve and extend with shared provider contract tests |
| Preview | AI binding and live smoke workflow changes | Existing workflow boundary is documented; live inference remains pending until the default-branch workflow includes the new step |
| Release | Append-only capability and project release requests | Reconcile names, dependencies and pins before first immutable tags |

PR #17 currently has an open, non-draft PR targeting main, at head 9d5704c7d46f7d79a96854ef19f4833bfc1636ec when assessed. Its description records successful required validation for that head, but also records that live AI inference against the updated Preview is pending. The PR currently reports mergeable: false; recheck GitHub's current mergeability before implementation or merge decisions. No submitted PR reviews or inline review threads were returned by the review endpoints during this assessment.

### 3.2 Gaps to address

1. **Mixed responsibilities:** the current server module combines provider invocation, educational task definitions, learner levels, safety instructions, prompt construction, cleanup, output validation and retry behaviour.
2. **Provider coupling:** the implementation calls env.AI.run() directly. Model selection is configurable, but provider invocation is not interchangeable.
3. **No canonical conversation contract:** the current public request is task, input, level and a string context; it is appropriate for the education demo, not a general provider contract.
4. **Instruction maintenance:** task, level and safety instructions are inline constants rather than composable, versioned assets with focused tests.
5. **Provider response normalization:** the current API returns only a string; provider finish reasons, usage metadata and normalized error categories are not represented.
6. **Security/abuse controls:** enabled Preview inference is publicly reachable without authentication or rate limiting. Size limits do not limit request frequency or aggregate spend.
7. **Future features:** no streaming, cancellation contract beyond client fetch abort, tool calls or multimodal message model. These are not all immediate requirements.

## 4. Proposed responsibility boundaries

    Project UI / project domain code
              |
              v
    Domain capability client (e.g. education-assistant)
      - task and domain API
      - trusted instruction composition
      - domain safety policy
      - domain output validation/cleanup
              |
              v
    AI inference capability
      - canonical messages/options
      - provider selection from trusted config
      - shared request limits and error mapping
      - normalized result and metadata
              |
              +-----------------------+
              |                       |
              v                       v
    Native Workers AI adapter     AI SDK adapter
              |                       |
              +-----------+-----------+
                          |
                     Model provider

### 4.1 AI inference capability

Own only provider-neutral inference concerns:

- A canonical message type with explicit system, user and assistant roles.
- A canonical generation request with messages and a small, documented set of generation options.
- A normalized response containing text, completion/finish information, provider/model identity and usage metadata when supplied by the provider.
- A small provider interface, for example generate(request): Promise<response>.
- Provider selection from trusted Worker configuration. Callers cannot select arbitrary providers, models, endpoints or credentials.
- Shared transport-independent error categories and common request bounds.
- Provider adapters that translate our canonical request into provider-specific formats and normalize their responses.

Do not expose Workers AI types, AI SDK types, provider-specific message formats or SDK dependencies through the consumer-facing contract.

### 4.2 Provider adapters

Keep both experiment-proven message approaches behind the same interface:

- **Native Workers AI adapter:** default path; direct binding integration, fewest dependencies and closest control over platform behaviour.
- **AI SDK adapter:** supported alternative if its dependency/build footprint is contained and it passes the same contract suite.

The experiment's flattened direct-prompt strategy is a comparison baseline, not a production adapter candidate. It repeatedly hit the output-token limit and produced malformed/repetitive responses in both seven-case runs.

Provider choice is centralised in trusted configuration. There must not be provider-specific branches in projects or domain capabilities.

The AI SDK adapter is retained only if it remains a small adapter rather than forcing SDK-specific types or patterns across the codebase. Confirm package size/build impact and provider feature parity before making it a mandatory dependency. Native remains the default unless later evidence supports a different choice.

### 4.3 Education assistant capability

Move the existing educational behaviour into a domain capability (suggested ID: education-assistant):

- Explain, summarize, practice and tutor use cases.
- Learning levels and task-specific behaviour.
- Age-appropriate safety and privacy instructions.
- Prompt/instruction composition.
- Education-specific response cleanup, validation and bounded retry.
- A stable client API suitable for Idea Garden and future learning projects.

The education capability depends on the AI inference capability. Idea Garden consumes the education capability, not the raw provider adapter.

### 4.4 Instruction assets and customisation

- Store instruction assets alongside the domain capability, not in provider adapters or project UI code.
- Compose a trusted base policy with task-specific and level-specific instructions.
- Version instruction changes with the owning capability release and document the composition order.
- Test instruction composition independently: required safety constraints must remain present, and learner/project input must never override trusted instructions.
- Permit only bounded, trusted project customisation through server-owned configuration or named extension points. Do not accept arbitrary client-supplied system prompts.
- Do not introduce a prompt registry, remote prompt-management service or dynamic policy editor until multiple real consumers need one.

### 4.5 Platform boundary

Do not add provider-specific logic to the workspace runtime or hosting adapter. The existing platform runtime should continue to compose versioned capabilities and provide typed request context. Only add platform-level AI contracts if a concrete cross-capability need cannot be expressed cleanly in the AI inference capability.

## 5. Canonical contract direction

The following is illustrative, not a final public TypeScript API:

    type ChatMessage = {
      role: "system" | "user" | "assistant";
      content: string;
    };

    type GenerationRequest = {
      messages: ChatMessage[];
      options?: {
        temperature?: number;
        maxOutputTokens?: number;
      };
    };

    type GenerationResult = {
      text: string;
      finishReason?: string;
      provider: string;
      model: string;
      usage?: {
        inputTokens?: number;
        outputTokens?: number;
      };
    };

The domain capability owns construction of trusted system instructions and conversation messages. The generic inference client should not let an untrusted project/browser caller override the trusted policy or provider configuration.

Start with synchronous text generation. Keep the shape evolvable, but do not add speculative generic abstractions for every possible provider feature.

## 6. Staged implementation checklist

### Stage 0 — Architecture and scope

- [x] Inspect PR #17 implementation, PR metadata/activity and existing capability/platform conventions.
- [x] Record what is already implemented and what is missing.
- [x] Preserve PR #40 as an experiment record; do not turn it into a second implementation branch.
- [ ] Agree the capability boundary and naming before changing release manifests or IDs.
- [ ] Confirm whether the AI SDK adapter can remain optional/contained in the server build.

### Stage 1 — Provider-neutral inference foundation

- [ ] Introduce the canonical message, generation request/result and error contracts.
- [ ] Add a minimal provider interface and central trusted provider factory/selection.
- [ ] Implement the native Workers AI adapter as the default.
- [ ] Implement the AI SDK adapter behind the same interface, subject to dependency/build-footprint review.
- [ ] Add shared contract tests that run against both adapters using deterministic provider fakes; add live inference checks separately.
- [ ] Verify that provider-specific types and branches do not leak into the domain capability or project client.
- [ ] Preserve trusted model/provider configuration and ensure callers cannot supply credentials, endpoints or arbitrary model names.

### Stage 2 — Extract educational behaviour

- [ ] Rename/restructure the current educational capability as education-assistant before its first immutable release.
- [ ] Make it depend on the generic AI inference capability.
- [ ] Move task, learning-level, safety and response instructions into versioned instruction assets.
- [ ] Add a tested instruction composer with an immutable trusted safety baseline.
- [ ] Keep education-specific cleanup, learner-facing validation and bounded retry in the education capability.
- [ ] Keep the existing Idea Garden user experience and use its client package as the consumer.
- [ ] Update capability registry, manifests, package names, changelogs, release requests, project pins and documentation consistently.
- [ ] Avoid retaining an alias or duplicate legacy capability unless a real released consumer requires migration support.

### Stage 3 — Security and operational readiness

- [ ] Decide the Preview access model; public unauthenticated inference must remain limited to supervised synthetic demonstrations.
- [ ] Add an appropriate authentication/bot-protection and rate-limiting strategy before broader exposure.
- [ ] Define per-request and aggregate usage/cost safeguards; request-size limits are not a spend control.
- [ ] Ensure secrets and provider configuration remain in trusted environment bindings.
- [ ] Verify that prompts, conversation content and provider errors are not inadvertently logged.
- [ ] Keep Production AI disabled and Idea Garden outside the Production portfolio until separately approved.
- [ ] Verify the actual deployed Preview live-inference suite after the workflow change is active on the default branch.

### Stage 4 — Consumer and release verification

- [ ] Confirm Idea Garden imports only the domain capability client.
- [ ] Confirm a second synthetic consumer can use the generic inference contract without provider-specific code (a contract fixture is sufficient; do not build a second product just to prove the point).
- [ ] Run the applicable workspace, backend, browser and release validations.
- [ ] Review generated bundles to confirm server adapters and provider dependencies are private and not copied into public client assets.
- [ ] Verify capability dependency closure, exact version pins and append-only release requests.
- [ ] Update PR description, changelogs, progress docs and this checklist with actual validation results.
- [ ] Do not merge or deploy without explicit approval.

## 7. Defer until a real requirement exists

These are intentionally out of the first foundation:

- Streaming response transport and incremental UI rendering.
- Audio, image and other multimodal inputs/outputs.
- Tool/function calling and agent orchestration.
- Server-side conversation persistence, memory and retrieval.
- Automatic provider failover, load balancing and model routing.
- Remote prompt registry/editor and tenant-managed prompt authoring.
- A general evaluation platform or broad accuracy benchmark suite.
- A generic workflow/agent platform built on top of AI.

The contract should not make these impossible, but implementation should wait for a concrete consumer and acceptance criteria.

## 8. Key trade-offs and decision gates

| Decision | Recommendation | Why |
|---|---|---|
| Start from scratch on main? | No, not yet | PR #17 already contains substantial tested educational functionality and follows capability conventions |
| Keep one monolithic educational ai capability? | No | It conflates reusable inference with educational policy and behaviour |
| Create a separate generic AI platform? | No | The existing versioned capability model already supplies the right packaging and dependency boundary |
| Keep both native and AI SDK approaches? | Yes, behind one adapter contract, subject to footprint/parity checks | Preserves the experiment's useful option without multiplying consumer patterns |
| Default provider | Native Workers AI | Fewer dependencies and direct platform integration |
| Rename before release? | Yes | The current ai capability is educational; correct the identity before its first immutable tag |
| Implement streaming/multimodal now? | No | No current consumer requirement or validated contract |
| Make Preview public broadly? | No | Authentication/bot protection, rate limits and cost controls are not yet in place |

## 9. Completion criteria

The foundation is ready when a project uses one domain-facing client API; the domain capability owns its instructions and policy; the AI inference capability owns one canonical provider-neutral contract; native and AI SDK adapters pass the same contract tests; provider selection remains trusted and centralised; and adding or switching an adapter does not require changes across project consumers.

The implementation is not complete merely because both providers can return text. Shared error handling, configuration boundaries, test coverage, dependency/build footprint, release metadata and Preview security must also be verified.
