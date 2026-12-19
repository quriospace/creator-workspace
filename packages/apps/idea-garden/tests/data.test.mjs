import assert from "node:assert/strict";
import test from "node:test";
import worker, { createWorker } from "../worker/index.mjs";

const userId = "11111111-1111-4111-8111-111111111111";
const env = {
  TURNSTILE_SITE_KEY: "public-site-key",
  TURNSTILE_SECRET_KEY: "server-only-secret",
  TURNSTILE_SESSION_SECRET: "session-secret-that-is-at-least-32-characters",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
  IDENTITY_HUB_HOST: "identity-hub.example.test",
  IDENTITY_HUB: { fetch: async () => Response.json({ user: { id: userId, isAnonymous: false, email: "person@example.test" } }) }
};
const gateFetch = async () => Response.json({ success: true, action: "project_access", hostname: "example.test" });
async function gateCookie(app) {
  const response = await app.fetch(new Request("https://example.test/_platform/turnstile/verify", {
    method: "POST", headers: { origin: "https://example.test", "content-type": "application/json" },
    body: JSON.stringify({ token: "opaque-token" })
  }), env);
  assert.equal(response.status, 204);
  return response.headers.get("set-cookie").split(";")[0];
}

test("health advertises the data capability without requiring database credentials", async () => {
  const response = await worker.fetch(new Request("https://example.test/health"), {});
  assert.equal(response.status, 200);
  assert.ok((await response.json()).capabilities.includes("data"));
});
test("garden endpoints reject absent identity before touching storage", async () => {
  let storageCalls = 0;
  const app = createWorker({ fetcher: gateFetch, capabilitiesFactory: async () => ({
    capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }],
    invoke: async name => { if (name === "turnstile.verify") return { status: "verified" }; storageCalls++; return []; }
  }) });
  const cookie = await gateCookie(app);
  const response = await app.fetch(new Request("https://example.test/api/garden", { headers: { cookie } }), {
    ...env, IDENTITY_HUB: { fetch: async () => Response.json({ user: null }) }
  });
  assert.equal(response.status, 401);
  assert.equal(storageCalls, 0);
});
test("garden reads use the exact user returned by the Identity Hub", async () => {
  const calls = [];
  const app = createWorker({ fetcher: gateFetch, capabilitiesFactory: async () => ({
    capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }],
    invoke: async (name, input) => { if (name === "turnstile.verify") return { status: "verified" }; calls.push({ name, input }); return [{ id: "row" }]; }
  }) });
  const cookie = await gateCookie(app);
  const response = await app.fetch(new Request("https://example.test/api/garden", { headers: { cookie: cookie + "; cw_identity=opaque" } }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(await response.json()).sort(), ["collections", "ideas", "links", "tags"]);
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => call.input.userId === userId));
});
test("idea creation writes owned rows across ideas, tags and the join table", async () => {
  const calls = [];
  const app = createWorker({ fetcher: gateFetch, capabilitiesFactory: async () => ({
    capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }],
    invoke: async (name, input) => {
      if (name === "turnstile.verify") return { status: "verified" };
      calls.push({ name, input });
      if (name === "data.select" && input.table === "collections") return [{ id: "collection-1" }];
      if (name === "data.insert" && input.table === "ideas") return [{ id: "idea-1", ...input.values }];
      if (name === "data.insert" && input.table === "tags") return [{ id: "tag-1", name: input.values.name }];
      return [];
    }
  }) });
  const cookie = await gateCookie(app);
  const response = await app.fetch(new Request("https://example.test/api/garden/ideas", {
    method: "POST", headers: { cookie: cookie + "; cw_identity=opaque", "content-type": "application/json" },
    body: JSON.stringify({ title: "Build a garden", collectionId: "collection-1", tags: ["design"] })
  }), env);
  assert.equal(response.status, 201);
  const writes = calls.filter(call => call.name === "data.insert");
  assert.ok(writes.every(call => call.input.userId === userId));
  assert.deepEqual(writes.map(call => call.input.table), ["ideas", "tags", "idea_tags"]);
});

test("guest identities can save data under the same stable identity ID", async () => {
  const guestId = "22222222-2222-4222-8222-222222222222";
  const calls = [];
  const app = createWorker({ fetcher: gateFetch, capabilitiesFactory: async () => ({
    capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }],
    invoke: async (name, input) => {
      if (name === "turnstile.verify") return { status: "verified" };
      calls.push({ name, input });
      return [{ id: "collection-guest", name: input.values?.name }];
    }
  }) });
  const cookie = await gateCookie(app);
  const guestEnv = { ...env, IDENTITY_HUB: { fetch: async () => Response.json({ user: { id: guestId, isAnonymous: true } }) } };
  const response = await app.fetch(new Request("https://example.test/api/garden/collections", {
    method: "POST", headers: { cookie: cookie + "; cw_identity=guest-session", "content-type": "application/json" },
    body: JSON.stringify({ name: "Guest collection" })
  }), guestEnv);
  assert.equal(response.status, 201);
  assert.equal(calls[0].input.userId, guestId);
});


test("garden API uses explicit method, validation, ownership and conflict statuses", async () => {
  const calls = [];
  const app = createWorker({ fetcher: gateFetch, capabilitiesFactory: async () => ({
    capabilities: [{ id: "idea-tags" }, { id: "turnstile" }, { id: "data" }],
    invoke: async (name, input) => {
      if (name === "turnstile.verify") return { status: "verified" };
      calls.push({ name, input });
      if (name === "data.select" && input.table === "collections") return [];
      if (name === "data.insert") throw new Error("Database insert failed: 23505");
      return [];
    }
  }) });
  const cookie = await gateCookie(app);
  const headers = { cookie: cookie + "; cw_identity=opaque", "content-type": "application/json" };
  const wrongMethod = await app.fetch(new Request("https://example.test/api/garden/ideas", { method: "GET", headers }), env);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "POST");
  const invalidTags = await app.fetch(new Request("https://example.test/api/garden/ideas", {
    method: "POST", headers, body: JSON.stringify({ title: "Idea", collectionId: "collection-1", tags: Array.from({ length: 9 }, (_, index) => "tag-" + index) })
  }), env);
  assert.equal(invalidTags.status, 400);
  assert.equal(calls.length, 0);
  const missingCollection = await app.fetch(new Request("https://example.test/api/garden/ideas", {
    method: "POST", headers, body: JSON.stringify({ title: "Idea", collectionId: "not-owned" })
  }), env);
  assert.equal(missingCollection.status, 404);
  const conflict = await app.fetch(new Request("https://example.test/api/garden/collections", {
    method: "POST", headers, body: JSON.stringify({ name: "Already exists" })
  }), env);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.headers.get("cache-control"), "no-store");
});
