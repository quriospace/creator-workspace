const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048;
const TIMEOUT_MS = 10_000;

export function createSiteverifyHostService({ secret, fetcher = fetch } = {}) {
  return async ({ token } = {}) => {
    if (typeof secret !== "string" || secret.trim().length === 0) {
      throw new Error("Turnstile verification is not configured.");
    }
    if (typeof token !== "string" || token.trim().length === 0 || token.length > MAX_TOKEN_LENGTH) {
      throw new Error("Invalid Turnstile token.");
    }

    const body = new URLSearchParams({ secret, response: token });
    let response;
    try {
      response = await fetcher(SITEVERIFY_URL, {
        method: "POST",
        redirect: "error",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
    } catch {
      throw new Error("Turnstile verification is unavailable.");
    }
    if (!response?.ok) throw new Error("Turnstile verification is unavailable.");

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error("Turnstile verification returned an invalid response.");
    }
    if (!payload || typeof payload !== "object" || typeof payload.success !== "boolean") {
      throw new Error("Turnstile verification returned an invalid response.");
    }
    const errorCodes = Array.isArray(payload["error-codes"]) ? payload["error-codes"] : [];
    if (errorCodes.some(code => ["internal-error", "missing-input-secret", "invalid-input-secret", "bad-request"].includes(code))) {
      throw new Error("Turnstile verification is unavailable.");
    }
    return Object.freeze({
      success: payload.success,
      action: typeof payload.action === "string" ? payload.action : null,
      hostname: typeof payload.hostname === "string" ? payload.hostname : null,
      expired: errorCodes.includes("timeout-or-duplicate")
    });
  };
}
