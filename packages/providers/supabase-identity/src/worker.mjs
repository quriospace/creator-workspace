function diagnosticValue(value) {
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? value : null;
}

function failureKind(error) {
  const code = String(error?.cause?.code || error?.code || "").toUpperCase();
  const message = String(error?.message || "").toLowerCase();
  if (["ENOTFOUND", "EAI_AGAIN", "EAI_FAIL"].includes(code) || /dns|name resolution|hostname/.test(message)) return "dns";
  if (["ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH"].includes(code) || /connection refused|connection reset|network connection/.test(message)) return "connection";
  if (["ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"].includes(code) || /timed? ?out|timeout/.test(message)) return "timeout";
  if (/tls|certificate|ssl/.test(message)) return "tls";
  return "unknown";
}

function normalizeUser(user) {
  if (!user || typeof user.id !== "string") return null;
  return Object.freeze({
    id: user.id,
    email: user.email || null,
    pendingEmail: user.new_email || null,
    emailConfirmedAt: user.email_confirmed_at || null,
    isAnonymous: user.is_anonymous === true,
    createdAt: user.created_at || null,
    displayName: user.user_metadata?.full_name || user.user_metadata?.name || null
  });
}

function providerError(error, stage, status, hostname, configurationHint = null, logger = console) {
  const diagnostic = Object.freeze({
    stage,
    errorType: diagnosticValue(error?.name) || "UnknownError",
    causeType: diagnosticValue(error?.cause?.name),
    causeCode: diagnosticValue(error?.cause?.code) || diagnosticValue(error?.code),
    failureKind: stage === "fetch" ? failureKind(error) : null,
    httpStatus: Number.isInteger(status) ? status : null,
    providerHost: hostname || null,
    ...(configurationHint ? { configurationHint } : {})
  });
  logger.error?.("[supabase-identity-provider] identity session verification or refresh failed", diagnostic);
  const wrapped = new Error("The identity provider could not validate the session.");
  wrapped.diagnostic = diagnostic;
  return wrapped;
}

export function createSupabaseIdentityVerifier({ url, publishableKey, fetcher = fetch, logger = console } = {}) {
  let endpoint = null;
  let refreshEndpoint = null;
  let origin = "";
  let hostname = null;
  let configurationError = null;
  let configurationHint = null;
  try {
    if (typeof url !== "string" || !url.trim()) {
      throw new TypeError("IDENTITY_PROVIDER_URL is required.");
    }

    const base = new URL(url.trim());
    if (base.protocol !== "https:") {
      throw new TypeError("IDENTITY_PROVIDER_URL must use HTTPS.");
    }
    if (typeof publishableKey !== "string" || !publishableKey.trim()) {
      throw new TypeError("IDENTITY_PROVIDER_PUBLISHABLE_KEY is required.");
    }

    origin = base.origin;
    hostname = base.hostname;
    endpoint = new URL("/auth/v1/user", base);
    refreshEndpoint = new URL("/auth/v1/token?grant_type=refresh_token", base);
  } catch (error) {
    configurationError = error;
    configurationHint = "Configure IDENTITY_PROVIDER_URL as the HTTPS Supabase project URL and IDENTITY_PROVIDER_PUBLISHABLE_KEY as its public key on the Identity Hub Worker.";
  }

  async function verifyAccessToken(token) {
    if (configurationError) {
      throw providerError(configurationError, "configuration", null, hostname, configurationHint, logger);
    }
    let response;
    try {
      response = await fetcher(endpoint, {
        headers: {
          apikey: publishableKey,
          authorization: "Bearer " + token
        },
        redirect: "manual"
      });
    } catch (error) {
      throw providerError(error, "fetch", null, hostname, null, logger);
    }
    if (response.status >= 300 && response.status < 400) {
      throw providerError(new Error("Identity provider redirected the validation request."), "redirect", response.status, hostname, null, logger);
    }
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) {
      throw providerError(new Error("Identity provider returned an unsuccessful validation response."), "response", response.status, hostname, null, logger);
    }
    try {
      return normalizeUser(await response.json());
    } catch (error) {
      throw providerError(error, "response", null, hostname, null, logger);
    }
  }

  async function refreshSession(refreshToken) {
    if (configurationError) throw providerError(configurationError, "configuration", null, hostname, configurationHint, logger);
    let response;
    try {
      response = await fetcher(refreshEndpoint, {
        method: "POST",
        headers: { apikey: publishableKey, "content-type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
        redirect: "manual"
      });
    } catch (error) { throw providerError(error, "fetch", null, hostname, null, logger); }
    if (response.status >= 300 && response.status < 400) {
      throw providerError(new Error("Identity provider redirected the refresh request."), "redirect", response.status, hostname, null, logger);
    }
    if ([400, 401, 403].includes(response.status)) return null;
    if (!response.ok) throw providerError(new Error("Identity provider returned an unsuccessful refresh response."), "response", response.status, hostname, null, logger);
    let session;
    try { session = await response.json(); }
    catch (error) { throw providerError(error, "response", null, hostname, null, logger); }
    const user = normalizeUser(session?.user);
    if (typeof session?.access_token !== "string" || !session.access_token ||
        typeof session?.refresh_token !== "string" || !session.refresh_token || !user) return null;
    return Object.freeze({ accessToken: session.access_token, refreshToken: session.refresh_token, user });
  }

  return Object.freeze({ origin, verifyAccessToken, refreshSession });
}
