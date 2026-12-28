import { createSupabaseIdentityVerifier } from "@creator-workspace/provider-supabase-identity/worker";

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

function cookieName(env) {
  const name = env.IDENTITY_COOKIE_NAME || "cw_identity";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) throw new Error("IDENTITY_COOKIE_NAME must be a valid cookie name.");
  return name;
}

function cookieHeader(value, domain, name, maxAge = 2592000) {
  return name + "=" + value + "; Domain=" + domain + "; Path=/; Max-Age=" + maxAge + "; Secure; HttpOnly; SameSite=Lax";
}

function expiredCookie(domain, name) {
  return name + "=; Domain=" + domain + "; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";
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
    isAnonymous: user.isAnonymous === true,
    createdAt: user.createdAt || null,
    displayName: user.displayName || null
  };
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

async function encryptAccessToken(session, secret) {
  const key = await encryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(session))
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
  const decoded = new TextDecoder().decode(plaintext);
  try {
    const session = JSON.parse(decoded);
    if (session && typeof session.accessToken === "string") return session;
  } catch {}
  return { accessToken: decoded, refreshToken: null };
}

function securityHeaders(authOrigin) {
  const connectSources = ["'self'", authOrigin, "https://challenges.cloudflare.com"].filter(Boolean).join(" ");
  return {
    "content-security-policy": ["default-src 'self'", "script-src 'self' https://challenges.cloudflare.com", "style-src 'self' 'unsafe-inline'", "connect-src " + connectSources, "frame-src https://challenges.cloudflare.com", "img-src 'self' data:", "font-src 'self' data:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join("; "),
    "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=()"
  };
}

function json(body, status = 200, headers = {}, authOrigin = "") {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...securityHeaders(authOrigin), ...headers }
  });
}

export function createWorker({ fetcher = fetch, verifierFactory = createSupabaseIdentityVerifier, logger = console } = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname === "/health" && request.method === "GET") {
        const health = { application: "identity-hub", status: "ok" };
        if (typeof env.SOURCE_COMMIT === "string" && env.SOURCE_COMMIT) health.sourceCommit = env.SOURCE_COMMIT;
        return json(health);
      }
      const verifier = verifierFactory({ url: env.IDENTITY_PROVIDER_URL, publishableKey: env.IDENTITY_PROVIDER_PUBLISHABLE_KEY, fetcher, logger });
      const respond = (body, status = 200, headers = {}) => json(body, status, headers, verifier.origin);


      if (url.pathname === "/api/redirect" && request.method === "GET") {
        const candidate = url.searchParams.get("returnTo");
        if (!candidate) return respond({ error: "A return URL is required." }, 400);
        let target;
        try { target = new URL(candidate); } catch { return respond({ error: "The return URL is invalid." }, 400); }
        if (target.protocol !== "https:" || target.username || target.password ||
            !allowedOrigins(env).includes(target.origin)) {
          return respond({ error: "The return URL is not an approved application origin." }, 403);
        }
        return respond({ url: target.href });
      }

      if (url.pathname === "/api/session" && request.method === "GET") {
        let domain, name;
        try { domain = cookieDomain(env, url.hostname); name = cookieName(env); } catch { return respond({ error: "Identity cookie configuration is invalid." }, 503); }
        const encryptedToken = readCookie(request, name);
        if (!encryptedToken) {
          logger.warn?.("[identity-hub] shared session unavailable", { reason: "cookie_absent" });
          return respond({ user: null });
        }
        let token;
        try {
          token = await decryptAccessToken(encryptedToken, env.IDENTITY_COOKIE_SECRET);
        } catch (error) {
          if (error instanceof Error && error.message.includes("IDENTITY_COOKIE_SECRET")) {
            return respond({ error: "Identity cookie encryption is not configured." }, 503);
          }
          logger.warn?.("[identity-hub] shared session unavailable", { reason: "cookie_undecryptable" });
          return respond({ user: null }, 401, { "set-cookie": expiredCookie(domain, name) });
        }
        let user;
        try {
          user = await verifier.verifyAccessToken(token.accessToken);
          if (!user && typeof token.refreshToken === "string" && token.refreshToken) {
            const refreshed = await verifier.refreshSession(token.refreshToken);
            if (!refreshed) logger.warn?.("[identity-hub] shared session unavailable", { reason: "refresh_token_rejected" });
            if (refreshed) {
              user = refreshed.user;
              const renewedCookie = await encryptAccessToken({
                accessToken: refreshed.accessToken,
                refreshToken: refreshed.refreshToken
              }, env.IDENTITY_COOKIE_SECRET);
              return respond({ user: safeUser(user) }, 200, {
                "set-cookie": cookieHeader(renewedCookie, domain, name)
              });
            }
          } else if (!user) {
            logger.warn?.("[identity-hub] shared session unavailable", { reason: "access_token_rejected" });
          }
        } catch (error) {
          const diagnostic = error?.diagnostic || { stage: "provider", errorType: "IdentityProviderError" };
          logger.warn?.("[identity-hub] shared session unavailable", {
            reason: "provider_unavailable",
            stage: diagnostic.stage || "unknown",
            failureKind: diagnostic.failureKind || null,
            httpStatus: Number.isInteger(diagnostic.httpStatus) ? diagnostic.httpStatus : null
          });
          const detail = [diagnostic.stage, diagnostic.errorType, diagnostic.causeType, diagnostic.causeCode, diagnostic.failureKind, diagnostic.httpStatus, diagnostic.providerHost].filter(Boolean).join("/");
          return respond({
            error: "Identity provider validation is temporarily unavailable (" + detail + ").",
            diagnostic
          }, 503);
        }
        if (!user) return respond({ user: null }, 401, { "set-cookie": expiredCookie(domain, name) });
        return respond({ user: safeUser(user) });
      }

      if (url.pathname === "/api/session" && request.method === "POST") {
        let domain, name;
        try { domain = cookieDomain(env, url.hostname); name = cookieName(env); } catch { return respond({ error: "Identity cookie configuration is invalid." }, 503); }
        const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        if (request.headers.get("origin") !== url.origin || contentType !== "application/json") {
          return respond({ error: "A same-origin JSON request is required." }, 403);
        }
        const declaredLength = Number(request.headers.get("content-length") || 0);
        if (declaredLength > 32768) return respond({ error: "Request body is too large." }, 400);
        let rawBody;
        try { rawBody = await request.text(); } catch { return respond({ error: "Invalid request body." }, 400); }
        if (rawBody.length > 32768) return respond({ error: "Request body is too large." }, 400);
        let body;
        try { body = JSON.parse(rawBody); } catch { return respond({ error: "Invalid JSON body." }, 400); }
        if (!body || typeof body.accessToken !== "string" || body.accessToken.length < 20 || body.accessToken.length > 16384 || typeof body.refreshToken !== "string" || body.refreshToken.length < 20 || body.refreshToken.length > 16384) {
          return respond({ error: "Valid identity access and refresh tokens are required." }, 400);
        }
        if (typeof env.IDENTITY_COOKIE_SECRET !== "string" || env.IDENTITY_COOKIE_SECRET.length < 32) {
          return respond({ error: "Identity cookie encryption is not configured on the Identity Hub." }, 503);
        }
        let user;
        try {
          user = await verifier.verifyAccessToken(body.accessToken);
        } catch (error) {
          const diagnostic = error?.diagnostic || { stage: "provider", errorType: "IdentityProviderError" };
          const detail = [diagnostic.stage, diagnostic.errorType, diagnostic.causeType, diagnostic.causeCode, diagnostic.failureKind, diagnostic.httpStatus, diagnostic.providerHost].filter(Boolean).join("/");
          return respond({
            error: "Identity provider validation is temporarily unavailable (" + detail + ").",
            diagnostic
          }, 503);
        }
        if (!user) return respond({ error: "The identity session is invalid or expired." }, 401, { "set-cookie": expiredCookie(domain, name) });
        try {
          const encryptedToken = await encryptAccessToken({ accessToken: body.accessToken, refreshToken: body.refreshToken }, env.IDENTITY_COOKIE_SECRET);
          return respond({ user: safeUser(user) }, 200, { "set-cookie": cookieHeader(encryptedToken, domain, name) });
        } catch {
          return respond({ error: "The shared identity cookie could not be encrypted." }, 503);
        }
      }

      if (url.pathname === "/api/session" && request.method === "DELETE") {
        let domain, name;
        try { domain = cookieDomain(env, url.hostname); name = cookieName(env); } catch { return respond({ error: "Identity cookie configuration is invalid." }, 503); }
        if (request.headers.get("origin") !== url.origin) return respond({ error: "A same-origin request is required." }, 403);
        return respond({ signedOut: true }, 200, { "set-cookie": expiredCookie(domain, name) });
      }

      if (url.pathname.startsWith("/api/")) return respond({ error: "Not found." }, 404);
      if (!env.ASSETS?.fetch) return respond({ error: "Static assets are unavailable." }, 503, {});
      const assetResponse = await env.ASSETS.fetch(request);
      const headers = new Headers(assetResponse.headers);
      for (const [name, value] of Object.entries(securityHeaders(verifier.origin))) headers.set(name, value);
      headers.set("strict-transport-security", "max-age=31536000");
      // Identity Hub assets must revalidate so a cached pre-refresh client cannot
      // keep posting access-token-only sessions to the refresh-token Worker.
      if (url.pathname === "/" || url.pathname === "/index.html" || url.pathname === "/app.js" || url.pathname.endsWith(".html")) {
        headers.set("cache-control", "no-store");
      }
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers
      });
    }
  };
}

export default createWorker();
