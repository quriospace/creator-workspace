# Changelog

## 1.0.0
- Initial independently versioned educational AI client and runtime capability.
- Added bounded Cloudflare Workers AI inference with disabled-by-default configuration and a 768-token generation ceiling.
- Supports multi-turn client chat through caller-supplied, bounded prior conversation context; the capability does not persist conversation history.
- Simplified tutor guidance to favor brief, natural conversational answers.
- Rejects long, instruction-heavy model output rather than exposing leaked prompt guidance to learners; retains targeted cleanup for known annotation patterns.
- No request rate limiter or authentication is included.
- Normalizes malformed pipe-delimited output, removes empty fields, deduplicates repeated fenced sections and substantial repeated paragraphs, and omits unsolicited code from learner-facing answers.
- Updated prompt regression tests for JSON-encoded conversation context, prompt-instruction leakage and repeated answer blocks.
