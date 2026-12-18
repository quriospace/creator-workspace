const ACTION_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const MAX_TOKEN_LENGTH = 2048;
const UNAVAILABLE_REASONS = new Set([
  "missing-secret",
  "invalid-secret",
  "provider-rejected-request",
  "provider-internal-error",
  "network-error",
  "fetch-timeout",
  "fetch-aborted",
  "fetch-type-error",
  "fetch-error",
  "http-error",
  "invalid-response",
  "provider-error"
]);

function invalid(reason) {
  return Object.freeze({ status: "rejected", reason });
}
function unavailable(reason = "provider-error") {
  return Object.freeze({
    status: "unavailable",
    reason: UNAVAILABLE_REASONS.has(reason) ? reason : "provider-error"
  });
}
function validHostname(hostname) {
  if (typeof hostname !== "string" || !hostname || hostname.length > 253) return false;
  try {
    const parsed = new URL("https://" + hostname);
    return parsed.hostname.toLowerCase() === hostname.toLowerCase() &&
      parsed.pathname === "/" && !hostname.endsWith(".");
  } catch {
    return false;
  }
}

export async function createCapability({ services } = {}) {
  const siteverify = services?.["turnstile.siteverify"];
  if (typeof siteverify !== "function") {
    throw new Error("Turnstile capability requires turnstile.siteverify.");
  }
  return Object.freeze({
    id: "turnstile",
    version: "1.0.0",
    services: Object.freeze({
      async "turnstile.verify"(input = {}) {
        const { token, action, hostname } = input && typeof input === "object" ? input : {};
        if (typeof token !== "string" || token.trim().length === 0 || token.length > MAX_TOKEN_LENGTH) {
          return invalid("invalid-token");
        }
        if (typeof action !== "string" || !ACTION_PATTERN.test(action)) {
          return invalid("invalid-action");
        }
        if (!validHostname(hostname)) return invalid("invalid-hostname");
        let result;
        try {
          result = await siteverify({ token });
        } catch {
          return unavailable();
        }
        if (result?.status === "unavailable") return unavailable(result.reason);
        if (!result || typeof result !== "object" || typeof result.success !== "boolean") {
          return unavailable();
        }
        if (result.success !== true) return invalid(result.expired === true ? "expired" : "invalid-token");
        if (result.action !== action) return invalid("action-mismatch");
        if (typeof result.hostname !== "string" || result.hostname.toLowerCase() !== hostname.toLowerCase()) {
          return invalid("hostname-mismatch");
        }
        return Object.freeze({ status: "verified" });
      }
    })
  });
}
