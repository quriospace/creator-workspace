import assert from "node:assert/strict";
import test from "node:test";
import { createWorker } from "../worker/index.mjs";

const env = {
  TURNSTILE_SITE_KEY: "public-site-key",
  TURNSTILE_SECRET_KEY: "server-only-secret",
  TURNSTILE_SESSION_SECRET: "session-secret-that-is-at-least-32-characters",
};
const successfulSiteverify = () =>
  Response.json({ success: true, action: "project_access", hostname: "example.test" });

async function getGateCookie(app) {
  const challenge = await app.fetch(new Request("https://example.test/"), env);
  assert.equal(challenge.status, 302);
  const response = await app.fetch(new Request("https://example.test/_platform/turnstile/verify", {
    method: "POST",
    headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ token: "fresh-token" })
  }), env);
  assert.equal(response.status, 204);
  return response.headers.get("set-cookie").split(";")[0];
}

test("identity session endpoint forwards only the shared identity cookie through the Hub service binding", async () => {
  let identityRequest;
  const app = createWorker({ fetcher: async () => successfulSiteverify() });
  const gateCookie = await getGateCookie(app);
  const identityEnv = {
    ...env,
    IDENTITY_HUB: {
      fetch: async request => {
        identityRequest = request;
        return Response.json({ user: { id: "user-123", email: "guest@example.test", isAnonymous: false } });
      }
    }
  };
  const response = await app.fetch(new Request("https://example.test/api/identity/session", {
    headers: { cookie: gateCookie + "; cw_identity=supabase-access-token; unrelated=ignored" }
  }), identityEnv);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-cw-identity-route"), "idea-garden");
  assert.equal(response.headers.get("x-cw-identity-upstream-status"), "200");
  assert.equal((await response.json()).user.id, "user-123");
  assert.equal(identityRequest.url, "https://identity-hub.quriospace.workers.dev/api/session");
  assert.equal(identityRequest.headers.get("cookie"), "cw_identity=supabase-access-token");
});

test("identity session endpoint reports no user without contacting the hub when no shared cookie exists", async () => {
  let identityCalls = 0;
  const app = createWorker({
    fetcher: async url => {
      if (String(url).startsWith("https://identity-hub.quriospace.workers.dev/")) identityCalls += 1;
      return successfulSiteverify();
    }
  });
  const gateCookie = await getGateCookie(app);
  const response = await app.fetch(new Request("https://example.test/api/identity/session", {
    headers: { cookie: gateCookie }
  }), { ...env, IDENTITY_HUB: { fetch: async () => { identityCalls += 1; } } });
  assert.deepEqual(await response.json(), { user: null });
  assert.equal(identityCalls, 0);
});


test("identity route marks Turnstile interception separately from proxy responses", async () => {
  const app = createWorker();
  const response = await app.fetch(new Request("https://example.test/api/identity/session"), env);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("x-cw-identity-gate"), "blocked");
  assert.equal(response.headers.has("x-cw-identity-route"), false);
});

test("identity route identifies an upstream Hub 404 without masking its response", async () => {
  const app = createWorker({ fetcher: async () => successfulSiteverify() });
  const gateCookie = await getGateCookie(app);
  const response = await app.fetch(new Request("https://example.test/api/identity/session", {
    headers: { cookie: gateCookie + "; cw_identity=opaque-encrypted-cookie" }
  }), { ...env, IDENTITY_HUB: {
    fetch: async () => Response.json({ error: "Not found." }, { status: 404 })
  }});
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("x-cw-identity-route"), "idea-garden");
  assert.equal(response.headers.get("x-cw-identity-upstream-status"), "404");
  assert.deepEqual(await response.json(), { error: "Not found." });
});


test("identity route reports a missing Hub service binding as a configuration error", async () => {
  const app = createWorker({ fetcher: async () => successfulSiteverify() });
  const gateCookie = await getGateCookie(app);
  const response = await app.fetch(new Request("https://example.test/api/identity/session", {
    headers: { cookie: gateCookie + "; cw_identity=opaque-encrypted-cookie" }
  }), env);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("x-cw-identity-error"), "hub-service-binding-missing");
});
