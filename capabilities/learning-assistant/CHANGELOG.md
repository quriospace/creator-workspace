# Changelog

## 0.1.0
- Introduce the Learning Assistant domain capability and client package.
- Move educational tasks, learning-level guidance, safety policy and learner-facing response validation behind the provider-neutral AI Inference service.
- Preserve explain, summarize, practice and tutor workflows, bounded retries, response cleanup and transient conversation context.
- Require the exact AI Inference capability dependency.
- Strengthen teen-safety handling for self-harm requests and disclosures, including refusal boundaries and trusted-adult escalation guidance.
- Reject oversized or provider-truncated learner responses and retry once rather than silently returning a truncated answer.
