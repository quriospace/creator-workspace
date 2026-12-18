function readCookie(request, name) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return "";
}

function cookieDomain(env, hostname) {
  const domain = String(env.IDENTITY_COOKIE_DOMAIN || "").replace(/^\./, "").toLowerCase();
  if (!domain || !(hostname === domain || hostname.endsWith("." + domain))) {
    throw new Error("IDENTITY_COOKIE_DOMAIN must be a parent domain of the Identity Hub host.");
  }
  return domain;
}

function cookieHeader(value, domain, maxAge = 3600) {
  return "cw_identity=" + value + "; Domain=" + domain + "; Path=/; Max-Age=" + maxAge + "; Secure; HttpOnly; SameSite=Lax";
}

function expiredCookie(domain) {
  return "cw_identity=; Domain=" + domain + "; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";
}

function allowedOrigins(env) {
  try {
    const value = JSON.parse(env.IDENTITY_ALLOWED_APP_ORIGINS || "[]");
    return Array.isArray(value) ? value.filter(item => typeof item === "string") : [];
  } catch {
    return String(env.IDENTITY_ALLOWED_APP_ORIGINS || "").split(",").map(item => item.trim()).filter(Boolean);
  }
}

function safeUser(user) {
  return {
    id: user.id,
    email: user.email || null,
    isAnonymous: user.is_anonymous === true,
    createdAt: user.created_at || null,
    displayName: user.user_metadata?.full_name || user.user_metadata?.name || null
  };
}

function diagnosticValue(value) {
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? value : null;
}

function fetchFailureKind(error) {
  const code = String(error?.cause?.code || error?.code || "").toUpperCase();
  const message = String(error?.message || "").toLowerCase();
  if (["ENOTFOUND", "EAI_AGAIN", "EAI_FAIL"].includes(code) || /dns|name resolution|hostname/.test(message)) return "dns";
  if (["ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH"].includes(code) || /connection refused|connection reset|network connection/.test(message)) return "connection";
  if (["ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"].includes(code) || /timed? ?out|timeout/.test(message)) return "timeout";
  if (/tls|certificate|ssl/.test(message)) return "tls";
  return "unknown";
}

function validationDiagnostic(error, env) {
  let supabaseHost = null;
  try {
    const hostname = new URL(env.SUPABASE_URL).hostname;
    if (/^[A-Za-z0-9.-]{1,253}$/.test(hostname)) supabaseHost = hostname;
  } catch {}
  const diagnostic = {
    stage: diagnosticValue(error?.identityStage) || "validation",
    errorType: diagnosticValue(error?.name) || "UnknownError",
    causeType: diagnosticValue(error?.cause?.name),
    causeCode: diagnosticValue(error?.cause?.code) || diagnosticValue(error?.code),
    failureKind: error?.identityStage === "fetch" ? fetchFailureKind(error) : null,
    httpStatus: Number.isInteger(error?.identityStatus) ? error.identityStatus : null,
    supabaseHost
  };
  console.error("[identity-hub] Supabase token validation failed", diagnostic);
  return diagnostic;
}

function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function encryptionKey(secret) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("IDENTITY_COOKIE_SECRET must contain at least 32 characters.");
  }
  const material = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", material, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptAccessToken(token, secret) {
  const key = await encryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(token)
  );
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.length);
  return encodeBase64Url(combined);
}

async function decryptAccessToken(value, secret) {
  const key = await encryptionKey(secret);
  const combined = decodeBase64Url(value);
  if (combined.length < 29) throw new Error("Invalid shared identity cookie.");
  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(plaintext);
}

async function validateAccessToken(token, env, fetcher) {
  let endpoint;
  try {
    endpoint = new URL("/auth/v1/user", env.SUPABASE_URL);
    if (endpoint.protocol !== "https:") throw new TypeError("Supabase URL must use HTTPS.");
  } catch (error) {
    error.identityStage = "url";
    throw error;
  }

  let response;
  try {
    response = await fetcher(endpoint, {
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        authorization: "Bearer " + token
      },
      // Do not forward a bearer token through an upstream redirect. Inspect
      // redirects explicitly so they are distinguishable from network errors.
      redirect: "manual"
    });
  } catch (error) {
    error.identityStage = "fetch";
    throw error;
  }

  if (response.status >= 300 && response.status < 400) {
    const error = new Error("Supabase Auth endpoint redirected.");
    error.identityStage = "redirect";
    error.identityStatus = response.status;
    throw error;
  }
  if (!response.ok) return null;
  try {
    const user = await response.json();
    return typeof user.id === "string" ? user : null;
  } catch (error) {
    error.identityStage = "response";
    throw error;
  }
}

function securityHeaders(env) {
  let supabaseOrigin = "";
  try {
    const url = new URL(env.SUPABASE_URL);
    if (url.protocol === "https:") supabaseOrigin = url.origin;
  } catch {}
  const connectSources = ["'self'", supabaseOrigin, "https://challenges.cloudflare.com"].filter(Boolean).join(" ");
  return {
    "content-security-policy": [
      "default-src 'self'",
      "script-src 'self' https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline'",
      "connect-src " + connectSources,
      "frame-src https://challenges.cloudflare.com",
      "img-src 'self' data:",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ].join("; "),
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=()"
  };
}

function json(body, status = 200, headers = {}, env = {}) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...securityHeaders(env), ...headers }
  });
}

export function createWorker({ fetcher = fetch } = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname === "/health" && request.method === "GET") {
        return json({ application: "identity-hub", status: "ok" });
      }

      if (url.pathname === "/api/redirect" && request.method === "GET") {
        const candidate = url.searchParams.get("returnTo");
        if (!candidate) return json({ error: "A return URL is required." }, 400);
        let target;
        try { target = new URL(candidate); } catch { return json({ error: "The return URL is invalid." }, 400); }
        if (target.protocol !== "https:" || target.username || target.password ||
            !allowedOrigins(env).includes(target.origin)) {
          return json({ error: "The return URL is not an approved application origin." }, 403);
        }
        return json({ url: target.href });
      }

      if (url.pathname === "/api/session" && request.method === "GET") {
        let domain;
        try { domain = cookieDomain(env, url.hostname); } catch { return json({ error: "Identity cookie configuration is invalid." }, 503); }
        const encryptedToken = readCookie(request, "cw_identity");
        if (!encryptedToken) return json({ user: null });
        let token;
        try {
          token = await decryptAccessToken(encryptedToken, env.IDENTITY_COOKIE_SECRET);
        } catch (error) {
          if (error instanceof Error && error.message.includes("IDENTITY_COOKIE_SECRET")) {
            return json({ error: "Identity cookie encryption is not configured." }, 503);
          }
          return json({ user: null }, 401, { "set-cookie": expiredCookie(domain) });
        }
        let user;
        try {
          user = await validateAccessToken(token, env, fetcher);
        } catch (error) {
          const diagnostic = validationDiagnostic(error, env);
          const detail = [diagnostic.stage, diagnostic.errorType, diagnostic.causeType, diagnostic.causeCode, diagnostic.failureKind, diagnostic.httpStatus, diagnostic.supabaseHost].filter(Boolean).join("/");
          return json({
            error: "Identity service is temporarily unavailable (" + detail + ").",
            diagnostic
          }, 503);
        }
        if (!user) return json({ user: null }, 401, { "set-cookie": expiredCookie(domain) });
        return json({ user: safeUser(user) });
      }

      if (url.pathname === "/api/session" && request.method === "POST") {
        let domain;
        try { domain = cookieDomain(env, url.hostname); } catch { return json({ error: "Identity cookie configuration is invalid." }, 503); }
        const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        if (request.headers.get("origin") !== url.origin || contentType !== "application/json") {
          return json({ error: "A same-origin JSON request is required." }, 403);
        }
        const declaredLength = Number(request.headers.get("content-length") || 0);
        if (declaredLength > 4096) return json({ error: "Request body is too large." }, 400);
        let rawBody;
        try { rawBody = await request.text(); } catch { return json({ error: "Invalid request body." }, 400); }
        if (rawBody.length > 4096) return json({ error: "Request body is too large." }, 400);
        let body;
        try { body = JSON.parse(rawBody); } catch { return json({ error: "Invalid JSON body." }, 400); }
        if (!body || typeof body.accessToken !== "string" || body.accessToken.length < 20 || body.accessToken.length > 2600) {
          return json({ error: "A valid Supabase access token is required." }, 400);
        }
        if (typeof env.IDENTITY_COOKIE_SECRET !== "string" || env.IDENTITY_COOKIE_SECRET.length < 32) {
          return json({ error: "Identity cookie encryption is not configured on the Identity Hub." }, 503);
        }
        let user;
        try {
          user = await validateAccessToken(body.accessToken, env, fetcher);
        } catch (error) {
          const diagnostic = validationDiagnostic(error, env);
          const detail = [diagnostic.stage, diagnostic.errorType, diagnostic.causeType, diagnostic.causeCode, diagnostic.failureKind, diagnostic.httpStatus, diagnostic.supabaseHost].filter(Boolean).join("/");
          return json({
            error: "Supabase identity validation is temporarily unavailable (" + detail + ").",
            diagnostic
          }, 503);
        }
        if (!user) return json({ error: "The Supabase session is invalid or expired." }, 401, { "set-cookie": expiredCookie(domain) });
        try {
          const encryptedToken = await encryptAccessToken(body.accessToken, env.IDENTITY_COOKIE_SECRET);
          return json({ user: safeUser(user) }, 200, { "set-cookie": cookieHeader(encryptedToken, domain) });
        } catch {
          return json({ error: "The shared identity cookie could not be encrypted." }, 503);
        }
      }

      if (url.pathname === "/api/session" && request.method === "DELETE") {
        let domain;
        try { domain = cookieDomain(env, url.hostname); } catch { return json({ error: "Identity cookie configuration is invalid." }, 503); }
        if (request.headers.get("origin") !== url.origin) return json({ error: "A same-origin request is required." }, 403);
        return json({ signedOut: true }, 200, { "set-cookie": expiredCookie(domain) });
      }

      if (url.pathname.startsWith("/api/")) return json({ error: "Not found." }, 404);
      if (!env.ASSETS?.fetch) return json({ error: "Static assets are unavailable." }, 503, {}, env);
      const assetResponse = await env.ASSETS.fetch(request);
      const headers = new Headers(assetResponse.headers);
      for (const [name, value] of Object.entries(securityHeaders(env))) headers.set(name, value);
      headers.set("strict-transport-security", "max-age=31536000");
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers
      });
    }
  };
}

export default createWorker();
