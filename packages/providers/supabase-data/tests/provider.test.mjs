import assert from "node:assert/strict";
import test from "node:test";
import { createRuntimeServices } from "../src/index.mjs";

const userId = "11111111-1111-4111-8111-111111111111";
function createStore({ url = "https://project.supabase.co", serviceRoleKey = "server-secret", schema = "idea_garden", fetcher } = {}) {
  return createRuntimeServices({
    config: { urlEnv: "SUPABASE_URL", serviceRoleKeyEnv: "SUPABASE_SERVICE_ROLE_KEY", schema },
    env: { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey },
    fetcher
  })["data.store"];
}
function fixture() {
  const requests = [];
  const fetcher = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    return Response.json([{ id: "row-1", user_id: userId }], { status: 200 });
  };
  return { requests, store: createStore({ fetcher }) };
}
test("requires a valid project URL and server-only key when the service is initialized", async () => {
  await assert.rejects(() => createStore({ url: "http://project.test" })({ operation: "select", table: "ideas", userId }), /project URL/);
  await assert.rejects(() => createStore({ serviceRoleKey: "" })({ operation: "select", table: "ideas", userId }), /service role key/);
});
test("scopes reads by the trusted user and selected schema", async () => {
  const { requests, store } = fixture();
  await store({ operation: "select", table: "ideas", userId, filters: { collection_id: "collection-1" } });
  const request = requests[0];
  assert.match(request.url, /\/rest\/v1\/ideas\?/);
  assert.match(request.url, /user_id=eq\./);
  assert.match(request.url, /collection_id=eq\./);
  assert.equal(request.options.headers.get("accept-profile"), "idea_garden");
  assert.match(request.options.headers.get("authorization"), /^Bearer server-secret$/);
});
test("injects user ownership on insert and rejects missing identities before I/O", async () => {
  const { requests, store } = fixture();
  await store({ operation: "insert", table: "collections", userId, values: { name: "Research" } });
  assert.equal(requests.length, 1);
  assert.match(requests[0].options.body, /"user_id":"11111111-1111-4111-8111-111111111111"/);
  await assert.rejects(() => store({ operation: "select", table: "ideas", userId: null }), /trusted authenticated user/);
  assert.equal(requests.length, 1);
});
test("scopes updates and deletes by both user and row ID", async () => {
  const { requests, store } = fixture();
  await store({ operation: "update", table: "ideas", userId, id: "row-1", values: { title: "Updated" } });
  await store({ operation: "delete", table: "ideas", userId, id: "row-1" });
  for (const request of requests) {
    assert.match(request.url, /user_id=eq\./);
    assert.match(request.url, /id=eq\.row-1/);
  }
  await assert.rejects(() => store({ operation: "update", table: "ideas", userId, id: "row-1", values: { user_id: "other" } }), /Invalid update/);
});
test("rejects unsafe schema, table, filter and operation identifiers", async () => {
  const { requests, store } = fixture();
  await assert.rejects(() => store({ operation: "select", table: "ideas;drop", userId }), /table name/);
  await assert.rejects(() => store({ operation: "select", table: "ideas", userId, filters: { "id;drop": "x" } }), /filter column/);
  await assert.rejects(() => store({ operation: "execute", table: "ideas", userId }), /Unsupported data operation/);
  assert.equal(requests.length, 0);
});
test("delete supports owner-scoped filters for composite-key relation rows", async () => {
  const { requests, store } = fixture();
  await store({ operation: "delete", table: "idea_tags", userId, filters: { idea_id: "idea-1" } });
  assert.ok(requests[0].url.includes("idea_id=eq.idea-1"));
  assert.ok(requests[0].url.includes("user_id=eq."));
});
test("delete refuses unbounded requests", async () => {
  const { store } = fixture();
  await assert.rejects(() => store({ operation: "delete", table: "idea_tags", userId }), /scoped filters/);
});
test("rejects invalid filter containers, ordering flags and immutable update columns", async () => {
  const { requests, store } = fixture();
  await assert.rejects(() => store({ operation: "select", table: "ideas", userId, filters: [] }), /Filters must be an object/);
  await assert.rejects(() => store({ operation: "select", table: "ideas", userId, ascending: "false" }), /Ascending must be a boolean/);
  for (const key of ["id", "created_at"]) {
    await assert.rejects(() => store({ operation: "update", table: "ideas", userId, id: "row-1", values: { [key]: "changed" } }), /Invalid update request/);
  }
  assert.equal(requests.length, 0);
});
test("runtime factory declares a lazy Data API host service from non-secret config", () => {
  const services = createRuntimeServices({
    config: { urlEnv: "SUPABASE_URL", serviceRoleKeyEnv: "SUPABASE_SERVICE_ROLE_KEY", schema: "idea_garden" },
    env: { SUPABASE_URL: "https://project.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "server-secret" },
    fetcher: async () => Response.json([])
  });
  assert.equal(typeof services["data.store"], "function");
  assert.throws(() => createRuntimeServices({ config: { urlEnv: "bad-name" }, env: {} }), /runtime configuration/);
});
