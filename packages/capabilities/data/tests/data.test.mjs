import assert from "node:assert/strict";
import test from "node:test";
import { createCapability } from "../src/index.mjs";

const userId = "11111111-1111-4111-8111-111111111111";
test("requires its narrow data store service", async () => {
  await assert.rejects(() => createCapability({ config: { tables: ["ideas"] }, services: {} }), /requires data.store/);
});
test("only exposes declared tables and requires an authenticated user", async () => {
  const calls = [];
  const capability = await createCapability({ config: { tables: ["ideas"] }, services: { "data.store": async input => { calls.push(input); return []; } } });
  await assert.rejects(() => capability.services["data.select"]({ table: "users", userId }), /not declared/);
  await assert.rejects(() => capability.services["data.select"]({ table: "ideas", userId: null }), /authenticated user/);
  assert.equal(calls.length, 0);
});
test("forwards validated operations and trusted user scope to the provider", async () => {
  const calls = [];
  const capability = await createCapability({ config: { tables: ["ideas", "tags"] }, services: { "data.store": async input => { calls.push(input); return [{ id: "idea-1" }]; } } });
  const result = await capability.services["data.insert"]({ table: "ideas", userId, values: { title: "Grow" } });
  assert.deepEqual(result, [{ id: "idea-1" }]);
  assert.deepEqual(calls[0], { table: "ideas", userId, values: { title: "Grow" }, operation: "insert" });
});
test("rejects invalid allowed-table declarations", async () => {
  await assert.rejects(() => createCapability({ config: { tables: ["ideas;drop"] }, services: { "data.store": async () => [] } }), /valid allowed tables/);
});
