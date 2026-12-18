const CHALLENGE_PATH = "/_platform/turnstile/challenge";
const VERIFY_PATH = "/_platform/turnstile/verify";
const ACTION = "project_access";
const SESSION_SECONDS = 12 * 60 * 60;
const MAX_BODY_BYTES = 8192;
const encoder = new TextEncoder();

function json(body, status) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
function redirect(url) {
  return new Response(null, { status: 302, headers: { location: url.toString(), "cache-control": "no-store" } });
}
function asString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
function cookieName(applicationId) {
  return "__Host-cw-" + applicationId;
}
function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function base64UrlDecode(value) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
function parseCookies(header) {
  const cookies = new Map();
  for (const part of (header || "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0) cookies.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
  }
  return cookies;
}
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function createSession(applicationId, hostname, secret, now) {
  const payload = base64UrlEncode(encoder.encode(JSON.stringify({
    applicationId, hostname, exp: Math.floor(now / 1000) + SESSION_SECONDS
  })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(payload));
  return payload + "." + base64UrlEncode(new Uint8Array(signature));
}
async function hasSession(request, applicationId, hostname, secret, now) {
  const value = parseCookies(request.headers.get("cookie")).get(cookieName(applicationId));
  if (!value) return false;
  const [payload, signature, ...extra] = value.split(".");
  if (!payload || !signature || extra.length) return false;
  try {
    const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), base64UrlDecode(signature), encoder.encode(payload));
    if (!valid) return false;
    const data = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload)));
    return data.applicationId === applicationId && data.hostname === hostname &&
      Number.isSafeInteger(data.exp) && data.exp > Math.floor(now / 1000);
  } catch {
    return false;
  }
}
function safeReturnTo(value, origin) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") ||
      value.includes(String.fromCharCode(92))) return "/";
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin) return "/";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/";
  }
}
function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character] || character);
}
function challengePage(siteKey, returnTo) {
  const returnJson = JSON.stringify(returnTo).replace(/</g, "\\u003c");
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verify access</title><style>body{font:16px system-ui,sans-serif;min-height:100vh;display:grid;place-items:center;margin:0;background:#f7f7f8;color:#202124}.panel{max-width:28rem;padding:2rem;background:white;border:1px solid #ddd;border-radius:1rem;text-align:center}#status{min-height:1.5rem;color:#555}</style></head><body><main class="panel"><h1>Verify access</h1><p>Complete the security check to continue.</p><div class="cf-turnstile" data-sitekey="' +
    escapeHtml(siteKey) + '" data-action="' + ACTION + '" data-callback="onTurnstileSuccess"></div><p id="status" role="status" aria-live="polite"></p></main><script>const returnTo=' + returnJson +
    ';window.onTurnstileSuccess=async function(token){const status=document.getElementById("status");status.textContent="Verifying…";try{const response=await fetch("' + VERIFY_PATH +
    '",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})});if(response.ok){location.replace(returnTo);return;}status.textContent="Verification failed. Please try again.";if(window.turnstile)window.turnstile.reset();}catch{status.textContent="Verification is temporarily unavailable. Please try again.";if(window.turnstile)window.turnstile.reset();}};</script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></body></html>';
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; script-src 'self' https://challenges.cloudflare.com 'unsafe-inline'; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; connect-src 'self' https://challenges.cloudflare.com"
    }
  });
}
async function readBoundedBody(request) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new Error("Request body too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function createTurnstileGate({
  verify, onVerificationUnavailable, onVerificationRejected, onConfigurationUnavailable, siteKey, siteverifyConfigured = true, sessionSecret, applicationId, enabled = true, now = Date.now
} = {}) {
  if (typeof verify !== "function") throw new TypeError("Turnstile gate requires a verify function.");
  if (typeof applicationId !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(applicationId)) {
    throw new TypeError("Turnstile gate requires a valid application ID.");
  }

  return async request => {
    if (!enabled) return null;
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") return null;

    const publicSiteKey = asString(siteKey);
    const signingSecret = asString(sessionSecret);
    const missingConfiguration = [
      !publicSiteKey ? "missing-site-key" : null,
      !siteverifyConfigured ? "missing-secret" : null,
      !signingSecret ? "missing-session-secret" : signingSecret.length < 32 ? "invalid-session-secret" : null
    ].filter(Boolean);
    const configured = missingConfiguration.length === 0;
    if (!configured) {
      try { onConfigurationUnavailable?.(missingConfiguration); } catch {}
      return json({ error: "Protected access is temporarily unavailable. Configure TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY, and TURNSTILE_SESSION_SECRET (minimum 32 characters)." }, 503);
    }

    if (url.pathname === CHALLENGE_PATH) {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET" } });
      const returnTo = safeReturnTo(url.searchParams.get("return"), url.origin);
      if (await hasSession(request, applicationId, url.hostname, signingSecret, now())) return redirect(new URL(returnTo, url.origin));
      return challengePage(publicSiteKey, returnTo);
    }

    if (url.pathname === VERIFY_PATH) {
      if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { allow: "POST" } });
      if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site") {
        return json({ error: "Forbidden." }, 403);
      }
      if ((request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase() !== "application/json") {
        return json({ error: "Invalid verification request." }, 400);
      }
      const contentLength = Number(request.headers.get("content-length") || 0);
      if (contentLength > MAX_BODY_BYTES) return json({ error: "Invalid verification request." }, 400);
      let body;
      try {
        body = JSON.parse(await readBoundedBody(request));
      } catch {
        return json({ error: "Invalid verification request." }, 400);
      }
      if (!body || typeof body.token !== "string" || !body.token.trim() || body.token.length > 2048) {
        return json({ error: "Invalid verification request." }, 400);
      }
      let result;
      try {
        result = await verify({ token: body.token, action: ACTION, hostname: url.hostname });
      } catch {
        result = { status: "unavailable" };
      }
      if (result?.status === "unavailable") {
        try { onVerificationUnavailable?.(result.reason || "provider-error"); } catch {}
        return json({ error: "Verification is temporarily unavailable." }, 503);
      }
      if (result?.status !== "verified") {
        try { onVerificationRejected?.(typeof result?.reason === "string" ? result.reason : "rejected"); } catch {}
        return json({ error: "Verification failed." }, 403);
      }

      const value = await createSession(applicationId, url.hostname, signingSecret, now());
      return new Response(null, {
        status: 204,
        headers: {
          "cache-control": "no-store",
          "set-cookie": cookieName(applicationId) + "=" + value + "; Max-Age=" + SESSION_SECONDS + "; Path=/; Secure; HttpOnly; SameSite=Lax"
        }
      });
    }

    if (await hasSession(request, applicationId, url.hostname, signingSecret, now())) return null;
    if (url.pathname.startsWith("/api/")) return json({ error: "Turnstile verification required." }, 403);
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Turnstile verification required." }, 403);

    const challenge = new URL(CHALLENGE_PATH, url.origin);
    challenge.searchParams.set("return", url.pathname + url.search);
    return redirect(challenge);
  };
}
