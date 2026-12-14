# QurioSpace AI architecture

**Status:** Implemented in PR #44; limited Preview verification completed  
**Decision date:** 2026-12-13  
**Implementation:** [PR #44](https://github.com/quriospace/creator-workspace-kit/pull/44)

## Architecture

QurioSpace uses the existing independently versioned capability system. The platform runtime remains AI-agnostic.

1. **Platform runtime** — discovers capabilities, resolves exact-version dependencies, composes services and routes, and provides generic runtime facilities. It contains no AI contracts, provider selection or inference logic.
2. **AI Inference** — optional technical capability registered as `ai-inference@0.1.0`. It owns the provider-neutral text-generation contract, trusted provider configuration, provider adapter boundary, response normalization, shared AI errors and common inference bounds.
3. **Learning Assistant** — educational domain capability registered as `learning-assistant@0.1.0`. It depends on the exact AI Inference version and owns learning workflows, learning levels, trusted instruction composition, age-appropriate behaviour, educational safety, response cleanup, learner-facing validation and bounded retry.
4. **Projects** — consume domain capabilities through their supported client APIs. They own the product experience and transient presentation state; they do not select providers, construct trusted system instructions or import provider-specific code.

AI Inference has no educational assumptions. Learning Assistant is the current domain consumer; a second domain consumer is not required to establish this boundary.

## AI Inference implementation

- Exposes a canonical role-based message and generation request/result contract.
- Uses trusted Worker configuration for provider and model selection. Callers cannot select arbitrary providers, models, endpoints or credentials.
- Uses one initial adapter: Native Workers AI role-based messages.
- Normalizes generated text, finish information, usage metadata when supplied, and shared error categories.
- Exposes an internal capability service to dependent capabilities; it is not a generic public inference endpoint.
- Keeps provider-specific types and dependencies behind the adapter.

## Learning Assistant implementation

- Supports explain, summarize, practice and tutor workflows.
- Supports the defined learning levels and composes safety, task, level, response and retry guidance from versioned instruction assets in `capabilities/learning-assistant/instructions/`.
- Treats learner input and conversation context as untrusted content, separate from trusted instructions.
- Applies bounded request, input, context and output handling, response cleanup and learner-facing validation.
- Retries an unusable response at most once from the original trusted messages; malformed drafts are not reused as model input.
- Provides the `@creator-workspace/learning-assistant` client and protected status/generate routes.

Instruction changes that alter capability behaviour require the corresponding capability version and changelog update.

## Idea Garden integration

- Idea Garden consumes `@creator-workspace/learning-assistant`; it has no direct AI Inference or provider dependency.
- Its chat supports tutor interactions and bounded recent-turn context.
- The visible transcript exists in browser memory only. Conversation history is not persisted server-side or restored after a page refresh.
- Idea Garden explicitly opts into CAPTCHA-protected anonymous demo sign-in. Password and OAuth login remain disabled; shared defaults remain opt-in.
- Idea records are isolated by the anonymous Supabase identity and protected by the existing row-level security policies.
- Idea Garden remains unpublished and is not part of the Production portfolio.

## Security and operational boundaries

- Shared Turnstile protection from PR #41 applies to project and capability APIs by default. It is bot protection, not user identity, authorization, rate limiting or cost control.
- Anonymous demo sign-in requires the Supabase CAPTCHA token and the corresponding Development Auth setting.
- Prompts, responses and conversation history are not persisted or content-logged by these capabilities.
- Preview inference is enabled through trusted Worker configuration. Production AI remains disabled.
- Preview use is limited and supervised; use synthetic, non-sensitive content.

**Deferred before broad access:** AI-specific rate limiting, usage accounting, aggregate cost controls and an operator-controlled kill switch. These are not implemented by PR #44 and must not be represented as available protections.

## Verification and release state

- Required CI passed on PR #44 head `79ab83d`: [run #49143708096](https://github.com/quriospace/creator-workspace-kit/actions/runs/49143708096). This includes AI Inference and Learning Assistant tests, workspace validation, independent Idea Garden build, Preview Worker build, browser tests, backend validation and release validation.
- The Preview deployment for PR head `79ab83d` completed successfully and its deployed UI smoke test passed: [run #49143757083](https://github.com/quriospace/creator-workspace-kit/actions/runs/49143757083). Preview URL: https://pr-44-creator-workspace-kit.dhairyagupta0103.workers.dev
- The project owner has manually confirmed that AI chat works through the Idea Garden UI. This confirms a live chat interaction; it does not claim that every manual verification scenario has been completed.
- CI capability tests use deterministic fake providers. They do not make live model calls.
- Append-only release requests are present for `ai-inference@0.1.0`, `learning-assistant@0.1.0` and `idea-garden@0.2.0`. Immutable tags are created by the repository release workflow after merge. Idea Garden's release request keeps `publish: false`.

## Deliberate scope

The current implementation is text-generation focused and maintains one provider adapter. It does not include streaming, multimodal generation, tool calling, agent orchestration, server-side conversation persistence, memory, retrieval, provider failover, remote instruction management or a general evaluation platform. Add these only when a concrete consumer requirement justifies them.

## Delivery boundary

PR #44 contains the implementation and release requests. This document records the architecture and current implementation state; it does not authorize merging, immutable release creation ahead of the repository workflow, Production deployment or enabling Production inference.
