import assert from "node:assert/strict";
import test from "node:test";
import { createBrowserMcpWorker, handleMcpRequest } from "../src/worker-router.mjs";

function fixture({ enabled = true, browser = true } = {}) {
  const calls = [];
  const worker = { fetch: async request => { calls.push("worker:" + new URL(request.url).pathname); return new Response("app"); } };
  const oauthProviderFactory = origin => ({
    fetch: async request => { calls.push("oauth:" + origin + new URL(request.url).pathname); return new Response("oauth"); }
  });
  return {
    calls,
    app: createBrowserMcpWorker({ worker, oauthProviderFactory, logger: { log() {}, error() {} } }),
    env: { BROWSER_MCP_ENABLED: enabled ? "true" : "false", BROWSER: browser ? {} : undefined }
  };
}

test("both MCP transports and OAuth discovery are routed through the OAuth provider", async () => {
  const { app, env, calls } = fixture();
  for (const path of ["/mcp", "/mcp/session", "/sse", "/sse/message", "/_oauth/authorize", "/_oauth/token", "/.well-known/oauth-protected-resource"]) {
    const response = await app.fetch(new Request("https://preview.example" + path), env, {});
    assert.equal(await response.text(), "oauth", path);
  }
  assert.equal(calls.length, 7);
  assert.ok(calls.every(call => call.startsWith("oauth:https://preview.example")));
});

test("the minimal health endpoint remains public and does not invoke OAuth", async () => {
  const { app, env, calls } = fixture();
  const response = await app.fetch(new Request("https://preview.example/mcp/health"), env, {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ready", transport: "streamable-http", provider: "cloudflare-browser-run" });
  assert.deepEqual(calls, []);
});

test("MCP and OAuth routes fail closed when Browser MCP is disabled or Browser Run is unavailable", async () => {
  for (const env of [{ BROWSER_MCP_ENABLED: "false", BROWSER: {} }, { BROWSER_MCP_ENABLED: "true" }]) {
    const { app } = fixture();
    for (const path of ["/mcp", "/sse", "/_oauth/token", "/.well-known/oauth-authorization-server"]) {
      const response = await app.fetch(new Request("https://preview.example" + path), env, {});
      assert.equal(response.status, 503, path);
    }
  }
});

test("ordinary application routes bypass the MCP OAuth provider", async () => {
  const { app, env, calls } = fixture();
  const response = await app.fetch(new Request("https://preview.example/projects/demo/"), env, {});
  assert.equal(await response.text(), "app");
  assert.deepEqual(calls, ["worker:/projects/demo/"]);
});

test("MCP exceptions log a redacted message and stack with the Cloudflare Ray ID", async () => {
  const entries = [];
  const logger = { log() {}, error: (event, details) => entries.push({event, details}) };
  const request = new Request("https://preview.example/mcp?state=oauth-state-secret", {
    method: "POST",
    headers: { "cf-ray": "ray-example", authorization: "Bearer access-token-secret" }
  });
  const error = new TypeError("Request failed: passphrase=private-value access_token=access-secret Bearer bearer-secret ?state=oauth-state-secret");
  await assert.rejects(handleMcpRequest(async () => { throw error; }, request, logger), error);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].event, "browser-mcp-handler-exception");
  assert.equal(entries[0].details.rayId, "ray-example");
  assert.match(entries[0].details.message, /Request failed/);
  assert.ok(entries[0].details.message.includes("[REDACTED]"));
  assert.ok(entries[0].details.stack.includes("worker-router.test.mjs"));
  const serialized = JSON.stringify(entries);
  for (const secret of ["private-value", "access-secret", "oauth-state-secret", "access-token-secret", "bearer-secret"]) {
    assert.equal(serialized.includes(secret), false, secret);
  }
});
