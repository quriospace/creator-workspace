import assert from "node:assert/strict";
import test from "node:test";
import { ensureKvNamespace } from "../scripts/cloudflare-resources.mjs";

const response = (result, status = 200) => ({
  status, ok: status >= 200 && status < 300,
  async json() { return { success: true, result }; }
});

test("reuses the persistent OAuth KV namespace for a deployment target", async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return response([{ id: "kv-preview", title: "creator-workspace-browser-mcp-oauth" }]);
  };
  const namespace = await ensureKvNamespace({
    token: "token", accountId: "account",
    title: "creator-workspace-browser-mcp-oauth", fetcher
  });
  assert.equal(namespace.id, "kv-preview");
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /storage\/kv\/namespaces/);
});

test("creates the persistent OAuth KV namespace when it does not exist", async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return options.method === "POST"
      ? response({ id: "kv-production", title: "creator-workspace-browser-mcp-production-oauth" })
      : response([]);
  };
  const namespace = await ensureKvNamespace({
    token: "token", accountId: "account",
    title: "creator-workspace-browser-mcp-production-oauth", fetcher
  });
  assert.equal(namespace.id, "kv-production");
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.method, "POST");
});
