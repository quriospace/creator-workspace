const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048;
const TIMEOUT_MS = 10_000;

function unavailable(reason) {
  return Object.freeze({ status: "unavailable", reason });
}

function networkFailureReason(error) {
  if (error?.name === "TimeoutError") return "fetch-timeout";
  if (error?.name === "AbortError") return "fetch-aborted";
  if (error?.name === "TypeError") return "fetch-type-error";
  return "fetch-error";
}

export function createSiteverifyHostService({ secret, fetcher = fetch } = {}) {
  return async ({ token } = {}) => {
    if (typeof secret !== "string" || secret.trim().length === 0) {
      return unavailable("missing-secret");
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
    } catch (error) {
      return unavailable(networkFailureReason(error));
    }
    if (!response?.ok) return unavailable("http-error");

    let payload;
    try {
      payload = await response.json();
    } catch {
      return unavailable("invalid-response");
    }
    if (!payload || typeof payload !== "object" || typeof payload.success !== "boolean") {
      return unavailable("invalid-response");
    }

    const errorCodes = Array.isArray(payload["error-codes"]) ? payload["error-codes"] : [];
    const providerFailures = new Map([
      ["internal-error", "provider-internal-error"],
      ["missing-input-secret", "missing-secret"],
      ["invalid-input-secret", "invalid-secret"],
      ["bad-request", "provider-rejected-request"]
    ]);
    const providerFailure = errorCodes.find(code => providerFailures.has(code));
    if (providerFailure) return unavailable(providerFailures.get(providerFailure));

    return Object.freeze({
      success: payload.success,
      action: typeof payload.action === "string" ? payload.action : null,
      hostname: typeof payload.hostname === "string" ? payload.hostname : null,
      expired: errorCodes.includes("timeout-or-duplicate")
    });
  };
}

export function createRuntimeServices({ config = {}, env = {}, fetcher = fetch } = {}) {
  if (typeof config.secretEnv !== "string" || !/^[A-Z][A-Z0-9_]*$/.test(config.secretEnv)) throw new TypeError("Cloudflare Turnstile runtime configuration requires a valid secretEnv name.");
  return Object.freeze({ "turnstile.siteverify": createSiteverifyHostService({ secret: env[config.secretEnv], fetcher }) });
}
