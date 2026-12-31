import assert from "node:assert/strict";
import test from "node:test";
import worker, { createWorker } from "../worker/index.mjs";

const env = {
  IDENTITY_PROVIDER_URL: "https://project.supabase.co",
  IDENTITY_PROVIDER_PUBLISHABLE_KEY: "public-key",
  IDENTITY_COOKIE_DOMAIN: "quriospace.workers.dev",
  IDENTITY_COOKIE_SECRET: "development-identity-cookie-secret-at-least-32-characters",
  IDENTITY_ALLOWED_APP_ORIGINS: JSON.stringify(["https://idea-garden.quriospace.workers.dev"])
};
const validToken = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.signature";
const user = { id: "user-123", email: "guest@example.test", is_anonymous: true, created_at: "2026-12-18T00:00:00Z" };

function createFetch({ valid = true } = {}) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url: String(url), options });
    return valid ? Response.json(user) : Response.json({ message: "invalid token" }, { status: 401 });
  };
  return { fetcher, calls };
}

async function createLegacySessionCookie(session) {
  const material = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.IDENTITY_COOKIE_SECRET));
  const key = await crypto.subtle.importKey("raw", material, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = new Uint8Array(12).fill(7);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(session)));
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(ciphertext), iv.length);
  let binary = "";
  for (const byte of combined) binary += String.fromCharCode(byte);
  return "cw_identity=" + btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

test("health remains public", async () => {
  const response = await worker.fetch(new Request("https://identity-hub.quriospace.workers.dev/health"), env);
  assert.deepEqual(await response.json(), { application: "identity-hub", status: "ok" });
});

test("validates the central access token and issues an encrypted shared HttpOnly cookie", async () => {
  const { fetcher, calls } = createFetch();
  const app = createWorker({ fetcher });
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.id, "user-123");
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /Domain=quriospace\.workers\.dev/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.equal(cookie.includes(validToken), false);
  assert.equal(calls[0].url, "https://project.supabase.co/auth/v1/user");
  assert.equal(calls[0].options.headers.authorization, "Bearer " + validToken);
  assert.equal(calls[0].options.redirect, "manual");
});


test("accepts access tokens that fit within the browser cookie limit", async () => {
  const app = createWorker({ fetcher: createFetch().fetcher });
  const accessToken = "a".repeat(3000);
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken })
  }), env);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  assert.ok(response.headers.get("set-cookie").split(";")[0].length <= 4096);
});

test("session creation reports missing cookie encryption configuration before contacting Supabase", async () => {
  const { fetcher, calls } = createFetch();
  const app = createWorker({ fetcher });
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), { ...env, IDENTITY_COOKIE_SECRET: "" });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Identity cookie encryption is not configured on the Identity Hub."
  });
  assert.equal(calls.length, 0);
});

test("invalid identity provider URL is identified before attempting the network request", async () => {
  let fetchCalled = false;
  const app = createWorker({ fetcher: async () => { fetchCalled = true; throw new Error("unexpected"); }, logger: { error() {} } });
  const invalidEnv = { ...env, IDENTITY_PROVIDER_URL: "not a valid URL" };
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), invalidEnv);
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.diagnostic.stage, "configuration");
  assert.equal(result.diagnostic.errorType, "TypeError");
  assert.equal(result.diagnostic.causeCode, "ERR_INVALID_URL");
  assert.match(result.diagnostic.configurationHint, /IDENTITY_PROVIDER_URL/);
  assert.equal(fetchCalled, false);
});

test("session creation exposes sanitized identity provider network diagnostics without leaking credentials", async () => {
  const secretMessage = "upstream unavailable " + validToken + " " + env.IDENTITY_PROVIDER_PUBLISHABLE_KEY;
  const cause = Object.assign(new Error(secretMessage), { code: "ECONNRESET" });
  const failure = Object.assign(new TypeError(secretMessage), { cause });
  const app = createWorker({ fetcher: async () => { throw failure; } });
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.error, "Identity provider validation is temporarily unavailable (fetch/TypeError/Error/ECONNRESET/connection/project.supabase.co).");
  assert.deepEqual(result.diagnostic, {
    stage: "fetch",
    errorType: "TypeError",
    causeType: "Error",
    causeCode: "ECONNRESET",
    failureKind: "connection",
    httpStatus: null,
    providerHost: "project.supabase.co"
  });
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(validToken), false);
  assert.equal(serialized.includes(env.IDENTITY_PROVIDER_PUBLISHABLE_KEY), false);
  assert.equal(serialized.includes(secretMessage), false);
});

test("provider HTTP outages preserve the shared cookie and return a diagnostic 503", async () => {
  const app = createWorker({
    fetcher: async () => Response.json({ error: "temporarily unavailable" }, { status: 503 })
  });
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.diagnostic.stage, "response");
  assert.equal(result.diagnostic.httpStatus, 503);
  assert.equal(response.headers.has("set-cookie"), false);
});

test("reads and validates the encrypted shared cookie; invalid tokens clear it", async () => {
  const valid = createFetch();
  const app = createWorker({ fetcher: valid.fetcher });
  const created = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  const cookie = created.headers.get("set-cookie").split(";")[0];

  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    headers: { cookie: "other=value; " + cookie }
  }), env);
  assert.equal((await response.json()).user.id, "user-123");

  const invalid = createWorker({ fetcher: createFetch({ valid: false }).fetcher });
  const expired = await invalid.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    headers: { cookie }
  }), env);
  assert.equal(expired.status, 401);
  assert.match(expired.headers.get("set-cookie"), /Max-Age=0/);
});

test("rejects cross-origin session creation and logout", async () => {
  const app = createWorker({ fetcher: createFetch().fetcher });
  const create = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://attacker.test", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  assert.equal(create.status, 403);
  const logout = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "DELETE",
    headers: { origin: "https://attacker.test" }
  }), env);
  assert.equal(logout.status, 403);
});

test("only redirects to explicitly allowed HTTPS application origins", async () => {
  const app = createWorker();
  const allowed = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/redirect?returnTo=https%3A%2F%2Fidea-garden.quriospace.workers.dev%2F"), env);
  assert.equal(allowed.status, 200);
  const rejected = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/redirect?returnTo=https%3A%2F%2Fevil.example%2F"), env);
  assert.equal(rejected.status, 403);
});

test("static requests are delegated to the application asset binding", async () => {
  const app = createWorker();
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/"), {
    ...env,
    ASSETS: { fetch: async () => new Response("identity portal") }
  });
  assert.equal(await response.text(), "identity portal");
  assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(response.headers.get("content-security-policy"), /https:\/\/project\.supabase\.co/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
});


test("identity provider outages do not invalidate the shared cookie", async () => {
  const app = createWorker({ fetcher: createFetch().fetcher });
  const created = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  const cookie = created.headers.get("set-cookie").split(";")[0];
  const unavailable = createWorker({ fetcher: async () => { throw new Error("upstream unavailable"); } });
  const response = await unavailable.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    headers: { cookie }
  }), env);
  assert.equal(response.status, 503);
  assert.equal(response.headers.has("set-cookie"), false);
});

test("identity provider redirects are reported distinctly without following the redirect", async () => {
  let requestedOptions;
  const app = createWorker({
    fetcher: async (_url, options) => {
      requestedOptions = options;
      return new Response(null, {
        status: 307,
        headers: { location: "https://unexpected.example/auth/v1/user" }
      });
    }
  });
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  assert.equal(response.status, 503);
  assert.equal(requestedOptions.redirect, "manual");
  const result = await response.json();
  assert.equal(result.diagnostic.stage, "redirect");
  assert.equal(result.diagnostic.httpStatus, 307);
  assert.equal(result.diagnostic.providerHost, "project.supabase.co");
  assert.equal(result.error, "Identity provider validation is temporarily unavailable (redirect/Error/307/project.supabase.co).");
  assert.equal(JSON.stringify(result).includes("unexpected.example"), false);
});

test("identity provider DNS failures are classified without exposing the underlying error message", async () => {
  const cause = Object.assign(new Error("getaddrinfo ENOTFOUND secret-project.supabase.co"), { code: "ENOTFOUND" });
  const failure = Object.assign(new TypeError("fetch failed"), { cause });
  const app = createWorker({ fetcher: async () => { throw failure; } });
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  const result = await response.json();
  assert.equal(result.diagnostic.failureKind, "dns");
  assert.equal(result.diagnostic.causeCode, "ENOTFOUND");
  assert.equal(result.error.includes("secret-project"), false);
});

test("Preview and Production use separate cookie names on their shared parent domain", async () => {
  const app = createWorker({ fetcher: createFetch().fetcher });
  const previewEnv = { ...env, IDENTITY_COOKIE_NAME: "cw_identity_preview" };
  const productionEnv = { ...env };
  const createSession = async (host, environment) => app.fetch(new Request("https://" + host + "/api/session", {
    method: "POST",
    headers: { origin: "https://" + host, "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), environment);
  const preview = await createSession("identity-hub-preview.quriospace.workers.dev", previewEnv);
  const production = await createSession("identity-hub.quriospace.workers.dev", productionEnv);
  const previewCookie = preview.headers.get("set-cookie").split(";")[0];
  const productionCookie = production.headers.get("set-cookie").split(";")[0];
  assert.match(previewCookie, /^cw_identity_preview=/);
  assert.match(productionCookie, /^cw_identity=/);
  const previewRead = await app.fetch(new Request("https://identity-hub-preview.quriospace.workers.dev/api/session", {
    headers: { cookie: productionCookie }
  }), previewEnv);
  const productionRead = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    headers: { cookie: previewCookie }
  }), productionEnv);
  assert.deepEqual(await previewRead.json(), { user: null });
  assert.deepEqual(await productionRead.json(), { user: null });
});


test("missing Identity Hub provider URL reports the required Worker variable", async () => {
  let fetchCalled = false;
  const app = createWorker({
    fetcher: async () => {
      fetchCalled = true;
      throw new Error("unexpected network request");
    }
  });
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), { ...env, IDENTITY_PROVIDER_URL: "" });

  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.diagnostic.stage, "configuration");
  assert.match(result.diagnostic.configurationHint, /IDENTITY_PROVIDER_URL/);
  assert.equal(fetchCalled, false);
});


test("legacy encrypted token-pair cookies are rejected", async () => {
  let providerCalls = 0;
  const app = createWorker({
    fetcher: async (_url, options) => {
      providerCalls += 1;
      return options.headers.authorization === "Bearer " + validToken
        ? Response.json(user)
        : Response.json({ message: "invalid token" }, { status: 401 });
    }
  });
  const cookie = await createLegacySessionCookie({
    accessToken: validToken,
    refreshToken: "legacy-refresh-token-must-not-be-used"
  });
  const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    headers: { cookie }
  }), env);
  assert.equal(response.status, 401);
  assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal(providerCalls, 1);
});

test("expired access tokens are rejected without a Worker-side refresh request", async () => {
  const calls = [];
  let initialValidation = true;
  const app = createWorker({
    fetcher: async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url).endsWith("/auth/v1/user")) {
        if (initialValidation) {
          initialValidation = false;
          return Response.json(user);
        }
        return Response.json({ message: "expired" }, { status: 401 });
      }
      throw new Error("Unexpected provider request.");
    }
  });
  const created = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", {
    method: "POST",
    headers: { origin: "https://identity-hub.quriospace.workers.dev", "content-type": "application/json" },
    body: JSON.stringify({ accessToken: validToken })
  }), env);
  const cookie = created.headers.get("set-cookie").split(";")[0];
  const expired = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev/api/session", { headers: { cookie } }), env);
  assert.equal(expired.status, 401);
  assert.match(expired.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.url === "https://project.supabase.co/auth/v1/user"));
});

test("identity page and JavaScript assets are not cached across session contract changes", async () => {
  const app = createWorker();
  const assets = { fetch: async request => new Response(new URL(request.url).pathname === "/app.js" ? "export {};" : "<html></html>", {
    headers: { "content-type": new URL(request.url).pathname === "/app.js" ? "text/javascript" : "text/html", "cache-control": "public, max-age=86400" }
  }) };
  for (const pathname of ["/", "/index.html", "/app.js"]) {
    const response = await app.fetch(new Request("https://identity-hub.quriospace.workers.dev" + pathname), { ...env, ASSETS: assets });
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});
