import assert from "node:assert/strict";
import test from "node:test";
import worker, { createWorker } from "../worker/index.mjs";

const env = {
  TURNSTILE_SITE_KEY: "public-site-key",
  TURNSTILE_SECRET_KEY: "server-only-secret",
  TURNSTILE_SESSION_SECRET: "session-secret-that-is-at-least-32-characters",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key"
};
const successfulSiteverify = async () =>
  Response.json({ success: true, action: "project_access", hostname: "example.test" });

async function getSessionCookie(app, fetchEnv = env) {
  const challenge = await app.fetch(new Request("https://example.test/"), fetchEnv);
  assert.equal(challenge.status, 302);
  const challengeUrl = new URL(challenge.headers.get("location"));
  assert.equal(challengeUrl.pathname, "/_platform/turnstile/challenge");
  const verified = await app.fetch(new Request("https://example.test/_platform/turnstile/verify", {
    method: "POST",
    headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ token: "opaque-token" })
  }), fetchEnv);
  assert.equal(verified.status, 204);
  return verified.headers.get("set-cookie").split(";")[0];
}

test("health reports the deployed source revision from its runtime binding", async () => {
  const response = await worker.fetch(new Request("https://example.test/health"), {
    SOURCE_COMMIT: "fixture-source-commit"
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    application: "idea-garden",
    status: "ok",
    sourceCommit: "fixture-source-commit",
    capabilities: ["idea-tags", "turnstile", "data", "ai"]
  });
});

test("concurrent requests share one capability runtime initialization", async () => {
  let initializationCount = 0;
  let releaseInitialization;
  const initializationBarrier = new Promise(resolve => {
    releaseInitialization = resolve;
  });
  const app = createWorker({
    capabilitiesFactory: async () => {
      initializationCount += 1;
      await initializationBarrier;
      return {
        capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }, { id: "ai" }],
        invoke: async () => undefined
      };
    }
  });

  const first = app.fetch(new Request("https://example.test/"), env);
  const second = app.fetch(new Request("https://example.test/"), env);
  assert.equal(initializationCount, 1);

  releaseInitialization();
  const responses = await Promise.all([first, second]);
  assert.deepEqual(responses.map(response => response.status), [302, 302]);
});

test("a failed capability runtime initialization can be retried", async () => {
  let initializationCount = 0;
  const app = createWorker({
    capabilitiesFactory: async () => {
      initializationCount += 1;
      if (initializationCount === 1) throw new Error("transient initialization failure");
      return {
        capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }, { id: "ai" }],
        invoke: async () => undefined
      };
    }
  });

  await assert.rejects(
    app.fetch(new Request("https://example.test/"), env),
    /transient initialization failure/
  );
  const response = await app.fetch(new Request("https://example.test/"), env);

  assert.equal(response.status, 302);
  assert.equal(initializationCount, 2);
});

test("the shared gate protects app pages and capability APIs by default", async () => {
  const app = createWorker({ fetcher: successfulSiteverify });
  const noSession = await app.fetch(new Request("https://example.test/api/ideas/tags", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "garden" })
  }), env);
  assert.equal(noSession.status, 403);

  const cookie = await getSessionCookie(app);
  const response = await app.fetch(new Request("https://example.test/api/ideas/tags", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ title: "Build a community garden", note: "Shared planting tools" })
  }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { tags: ["community", "garden", "planting", "shared"] });
});

test("the shared verification route issues a session only after Siteverify succeeds", async () => {
  let submitted;
  const app = createWorker({ fetcher: async (url, options) => {
    submitted = { url, options };
    return successfulSiteverify();
  }});
  const response = await app.fetch(new Request("https://example.test/_platform/turnstile/verify", {
    method: "POST",
    headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ token: "opaque-token" })
  }), env);
  assert.equal(response.status, 204);
  assert.equal(submitted.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.deepEqual(Object.fromEntries(submitted.options.body), {
    secret: "server-only-secret", response: "opaque-token"
  });
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
});

test("rejected tokens and provider outages fail closed without a session", async () => {
  const rejected = createWorker({ fetcher: async () => Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] }) });
  const rejectedResponse = await rejected.fetch(new Request("https://example.test/_platform/turnstile/verify", {
    method: "POST", headers: { origin: "https://example.test", "content-type": "application/json" }, body: JSON.stringify({ token: "old-token" })
  }), env);
  assert.equal(rejectedResponse.status, 403);
  assert.equal(rejectedResponse.headers.has("set-cookie"), false);

  const unavailable = createWorker({ fetcher: async () => { throw new Error("network detail"); } });
  const unavailableResponse = await unavailable.fetch(new Request("https://example.test/_platform/turnstile/verify", {
    method: "POST", headers: { origin: "https://example.test", "content-type": "application/json" }, body: JSON.stringify({ token: "token" })
  }), env);
  assert.equal(unavailableResponse.status, 503);
  assert.equal(unavailableResponse.headers.has("set-cookie"), false);
  assert.equal((await unavailableResponse.text()).includes("network detail"), false);
});

test("verification rejects malformed, oversized, wrong-origin and wrong-content-type requests", async () => {
  const app = createWorker({ fetcher: async () => { throw new Error("must not be called"); } });
  const request = (headers, body) => app.fetch(new Request("https://example.test/_platform/turnstile/verify", {
    method: "POST", headers, body
  }), env);
  assert.equal((await request({ origin: "https://example.test", "content-type": "application/json" }, "{")).status, 400);
  assert.equal((await request({ origin: "https://example.test", "content-type": "application/jsonp" }, "{}")).status, 400);
  assert.equal((await request({ origin: "https://attacker.test", "content-type": "application/json" }, "{}")).status, 403);
  assert.equal((await request({ origin: "https://example.test", "content-type": "application/json" }, "x".repeat(8193))).status, 400);
});

test("missing runtime secrets fail closed for protected pages", async () => {
  const app = createWorker({ capabilitiesFactory: async () => ({ capabilities: [], invoke: async () => null }) });
  const response = await app.fetch(new Request("https://example.test/"), {});
  assert.equal(response.status, 503);
  assert.match(await response.text(), /TURNSTILE_SITE_KEY/);
});


test("idea PATCH diffs tag relations and inserts only missing owner-scoped links", async () => {
  const calls = [];
  const app = createWorker({
    fetcher: successfulSiteverify,
    capabilitiesFactory: async () => ({
      capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }, { id: "ai" }],
      invoke: async (name, input) => {
        calls.push({ name, input });
        if (name === "turnstile.verify") return { status: "verified" };
        if (name === "data.select" && input.table === "ideas") return [{ id: "idea-1", title: "Before", note: "Old" }];
        if (name === "data.select" && input.table === "idea_tags") return [{ tag_id: "old-tag" }];
        if (name === "data.update") return [{ id: "idea-1", title: "Updated", note: "Notes" }];
        if (name === "data.insert" && input.table === "tags") return [{ id: "tag-1", name: "research" }];
        if (name === "data.insert" && input.table === "idea_tags") return [{ idea_id: "idea-1", tag_id: "tag-1" }];
        return [];
      }
    })
  });
  const gateCookie = await getSessionCookie(app);
  const response = await app.fetch(new Request("https://example.test/api/garden/ideas/idea-1", {
    method: "PATCH",
    headers: { cookie: gateCookie + "; cw_identity=opaque-token", origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ title: "Updated", note: "Notes", tags: ["Research"] })
  }), {
    ...env,
    IDENTITY_HUB_HOST: "identity-hub.example.test",
    IDENTITY_HUB: { fetch: async () => Response.json({ user: { id: "11111111-1111-4111-8111-111111111111", isAnonymous: false } }) }
  });
  assert.equal(response.status, 200);
  assert.ok(calls.some(call => call.name === "data.select" && call.input.table === "idea_tags" && call.input.filters.idea_id === "idea-1"));
  assert.ok(calls.some(call => call.name === "data.insert" && call.input.table === "idea_tags" && call.input.onConflict === "idea_id,tag_id"));
  assert.ok(calls.some(call => call.name === "data.delete" && call.input.table === "idea_tags" && call.input.filters.tag_id === "old-tag"));
});
