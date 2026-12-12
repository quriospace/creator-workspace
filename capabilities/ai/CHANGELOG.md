# Changelog

## 1.0.0
- Initial independently versioned educational AI client and runtime capability.
- Added bounded Cloudflare Workers AI inference with disabled-by-default configuration, concise response guidance and a 768-token generation ceiling.
- Supports multi-turn client chat through caller-supplied, bounded prior conversation context; the capability does not persist conversation history.
- Hardened tutor instructions and JSON-encoded conversation data; strips recognisable internal annotations and exercise-control text from returned model responses.
- No request rate limiter or authentication is included.
- Updated prompt regression tests to assert the current JSON-encoded untrusted-context contract rather than the superseded plain-text context marker.
